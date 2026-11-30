import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square } from 'chess.js';
import type { MoveClassification } from '../types/chess';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export interface BoardLastMoveInfo {
  from: Square;
  to: Square;
  piece?: PieceSymbol;
  color?: Color;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  san?: string;
  fenBefore?: string;
  classification?: MoveClassification;
}

export interface PieceSlideVector {
  square: Square;
  slideX: string;
  slideY: string;
  tiltSign: number;
  distanceSquares: number;
}

export interface MoveTrailGeometry {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
}

export interface CapturedPieceGhost {
  square: Square;
  piece: { type: PieceSymbol; color: Color };
  knockX: string;
  knockY: string;
  knockRot: string;
}

export interface MoveAnimationDescriptor {
  key: string;
  primary: PieceSlideVector;
  trail: MoveTrailGeometry;
  secondaryRook: PieceSlideVector | null;
  capturedGhost: CapturedPieceGhost | null;
  isCapture: boolean;
  isPromotion: boolean;
  isCastle: boolean;
}

function squareToGrid(sq: Square, orientation: Color): { col: number; row: number } | null {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankNum = parseInt(sq[1], 10);
  if (fileIdx < 0 || Number.isNaN(rankNum) || rankNum < 1 || rankNum > 8) return null;
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? 8 - rankNum : rankNum - 1;
  return { col, row };
}

function buildSlideVector(
  from: Square,
  to: Square,
  orientation: Color,
  pieceContainerPct: number
): PieceSlideVector | null {
  const origin = squareToGrid(from, orientation);
  const dest = squareToGrid(to, orientation);
  if (!origin || !dest) return null;

  const scaleFactor = 100 / pieceContainerPct;
  const deltaCol = origin.col - dest.col;
  const deltaRow = origin.row - dest.row;
  const moveCol = dest.col - origin.col;
  const moveRow = dest.row - origin.row;
  const distanceSquares = Math.hypot(moveCol, moveRow);

  // Banking tilt leans subtly toward horizontal travel direction (or slight clockwise lift on pure vertical)
  const tiltSign = moveCol !== 0 ? Math.sign(moveCol) : moveRow <= 0 ? 0.45 : -0.45;

  return {
    square: to,
    slideX: `${deltaCol * 100 * scaleFactor}%`,
    slideY: `${deltaRow * 100 * scaleFactor}%`,
    tiltSign,
    distanceSquares,
  };
}

function findCastlingRookMove(
  lastMove: BoardLastMoveInfo,
  fenAfter: string
): { from: Square; to: Square } | null {
  const isCastle = Boolean(lastMove.san && (lastMove.san.startsWith('O-O') || lastMove.san.startsWith('0-0')));
  if (!isCastle) return null;

  const isQueenside = lastMove.san!.startsWith('O-O-O') || lastMove.san!.startsWith('0-0-0');
  const rank = lastMove.to[1];
  const rookTo = `${isQueenside ? 'd' : 'f'}${rank}` as Square;

  // If fenBefore is available, detect exact rook origin (supports both Standard Chess and Chess960!)
  if (lastMove.fenBefore) {
    try {
      const beforeChess = new Chess(lastMove.fenBefore);
      const afterChess = new Chess(fenAfter);
      const moverColor: Color = lastMove.color ?? beforeChess.turn();
      const beforeRooks: Square[] = [];
      const afterRooks: Square[] = [];

      for (const file of FILES) {
        const sq = `${file}${rank}` as Square;
        const bp = beforeChess.get(sq);
        const ap = afterChess.get(sq);
        if (bp && bp.type === 'r' && bp.color === moverColor) beforeRooks.push(sq);
        if (ap && ap.type === 'r' && ap.color === moverColor) afterRooks.push(sq);
      }

      const vacatedRook = beforeRooks.find((sq) => !afterRooks.includes(sq));
      const arrivedRook = afterRooks.find((sq) => !beforeRooks.includes(sq));
      if (vacatedRook && arrivedRook) {
        return { from: vacatedRook, to: arrivedRook };
      }
      // Chess960 edge case: King moved onto Rook's original square and Rook moved onto King's original square or rookTo
      if (vacatedRook && rookTo !== vacatedRook) {
        return { from: vacatedRook, to: rookTo };
      }
    } catch {
      // Fall back to standard castling rook coordinates below
    }
  }

  const standardRookFrom = `${isQueenside ? 'a' : 'h'}${rank}` as Square;
  return { from: standardRookFrom, to: rookTo };
}

function detectCapturedSquare(lastMove: BoardLastMoveInfo): Square {
  // Handle en passant: pawn moves diagonally onto an empty square in fenBefore
  if (
    lastMove.captured === 'p' &&
    lastMove.piece === 'p' &&
    lastMove.from[0] !== lastMove.to[0] &&
    lastMove.fenBefore
  ) {
    try {
      const beforeChess = new Chess(lastMove.fenBefore);
      if (!beforeChess.get(lastMove.to)) {
        return `${lastMove.to[0]}${lastMove.from[1]}` as Square;
      }
    } catch {
      // Fallback to destination square
    }
  }
  return lastMove.to;
}

export function computeMoveAnimation(params: {
  lastMove: BoardLastMoveInfo | null | undefined;
  orientation: Color;
  fenAfter: string;
  pieceContainerPct?: number;
}): MoveAnimationDescriptor | null {
  const { lastMove, orientation, fenAfter, pieceContainerPct = 88 } = params;
  if (!lastMove) return null;

  const primary = buildSlideVector(lastMove.from, lastMove.to, orientation, pieceContainerPct);
  if (!primary) return null;

  const origin = squareToGrid(lastMove.from, orientation)!;
  const dest = squareToGrid(lastMove.to, orientation)!;
  const x1 = origin.col * 100 + 50;
  const y1 = origin.row * 100 + 50;
  const x2 = dest.col * 100 + 50;
  const y2 = dest.row * 100 + 50;
  const length = Math.hypot(x2 - x1, y2 - y1);

  const isCastle = Boolean(lastMove.san && (lastMove.san.startsWith('O-O') || lastMove.san.startsWith('0-0')));
  const rookMove = isCastle ? findCastlingRookMove(lastMove, fenAfter) : null;
  const secondaryRook = rookMove
    ? buildSlideVector(rookMove.from, rookMove.to, orientation, pieceContainerPct)
    : null;

  const isCapture = Boolean(lastMove.captured);
  let capturedGhost: CapturedPieceGhost | null = null;
  if (lastMove.captured) {
    const moverColor: Color = lastMove.color ?? (fenAfter.split(' ')[1] === 'w' ? 'b' : 'w');
    const capturedColor: Color = moverColor === 'w' ? 'b' : 'w';
    const captureSq = detectCapturedSquare(lastMove);
    const dx = dest.col - origin.col;
    const dy = dest.row - origin.row;
    const mag = Math.hypot(dx, dy) || 1;
    const ux = dx / mag;
    const uy = dy / mag;
    capturedGhost = {
      square: captureSq,
      piece: { type: lastMove.captured, color: capturedColor },
      knockX: `${Math.round(ux * 92)}%`,
      knockY: `${Math.round(uy * 92 - 18)}%`,
      knockRot: `${Math.round((ux !== 0 ? Math.sign(ux) : 1) * 34)}deg`,
    };
  }

  const fenPlacement = fenAfter.split(' ')[0];

  return {
    key: `${lastMove.from}-${lastMove.to}-${fenPlacement}`,
    primary,
    trail: { x1, y1, x2, y2, length },
    secondaryRook,
    capturedGhost,
    isCapture,
    isPromotion: Boolean(lastMove.promotion),
    isCastle,
  };
}

export interface BoardOutcomeInput {
  kind: 'checkmate' | 'resign' | 'timeout' | 'draw';
  loser?: Color | null;
  winner?: Color | null;
}

export interface BoardOutcomeAnimation {
  kind: 'checkmate' | 'resign' | 'timeout';
  defeatedKingColor: Color;
  defeatedKingSquare: Square;
  winnerKingColor: Color;
  winnerKingSquare: Square | null;
  /** +1 tips king clockwise (right), -1 tips counter-clockwise (left) away from strike & edges */
  toppleDirection: 1 | -1;
  key: string;
}

/**
 * Resolves Checkmate and Defeated ("Dead") King animation state for any board position.
 * Works automatically from FEN checkmate state (Live Play, Chess960, Review/Analysis)
 * as well as explicit resign/timeout outcomes on the final ply.
 */
export function resolveBoardOutcomeAnimation(params: {
  chess: Chess;
  fen: string;
  orientation: Color;
  lastMove?: BoardLastMoveInfo | null;
  boardOutcome?: BoardOutcomeInput | null;
}): BoardOutcomeAnimation | null {
  const { chess, fen, orientation, lastMove, boardOutcome } = params;

  let kind: 'checkmate' | 'resign' | 'timeout' | null = null;
  let defeatedKingColor: Color | null = null;

  if (chess.isCheckmate()) {
    kind = 'checkmate';
    defeatedKingColor = chess.turn();
  } else if (boardOutcome && (boardOutcome.kind === 'resign' || boardOutcome.kind === 'timeout') && boardOutcome.loser) {
    kind = boardOutcome.kind;
    defeatedKingColor = boardOutcome.loser;
  }

  if (!kind || !defeatedKingColor) return null;

  const winnerKingColor: Color = defeatedKingColor === 'w' ? 'b' : 'w';
  let defeatedKingSquare: Square | null = null;
  let winnerKingSquare: Square | null = null;

  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type !== 'k') continue;
      if (p.color === defeatedKingColor) defeatedKingSquare = p.square;
      else if (p.color === winnerKingColor) winnerKingSquare = p.square;
    }
  }

  if (!defeatedKingSquare) return null;

  const kingGrid = squareToGrid(defeatedKingSquare, orientation);
  let toppleDirection: 1 | -1 = 1;

  if (kingGrid) {
    // Keep toppled king inside the board frame when on extreme outer files
    if (kingGrid.col === 7) {
      toppleDirection = -1;
    } else if (kingGrid.col === 0) {
      toppleDirection = 1;
    } else if (kind === 'checkmate' && lastMove) {
      const attackerGrid = squareToGrid(lastMove.to, orientation);
      if (attackerGrid && attackerGrid.col !== kingGrid.col) {
        // Fall away from the delivering checkmate piece
        toppleDirection = attackerGrid.col < kingGrid.col ? 1 : -1;
      } else {
        toppleDirection = kingGrid.col >= 4 ? -1 : 1;
      }
    } else {
      toppleDirection = kingGrid.col >= 4 ? -1 : 1;
    }
  }

  const fenPlacement = fen.split(' ')[0];
  return {
    kind,
    defeatedKingColor,
    defeatedKingSquare,
    winnerKingColor,
    winnerKingSquare,
    toppleDirection,
    key: `${kind}-${defeatedKingSquare}-${fenPlacement}`,
  };
}

/**
 * Computes the dramatic reveal delay before GameOverModal appears so players can watch
 * the checkmate strike and defeated king topple cleanly on the board.
 */
export function getGameOverModalDelayMs(params: {
  animationLevel: 'off' | 'subtle' | 'smooth' | 'expressive';
  checkmateAnimation: boolean;
  reason: string;
  isDecisive: boolean;
}): number {
  if (params.animationLevel === 'off' || !params.checkmateAnimation) return 0;
  if (params.reason === 'Checkmate') return 1150;
  if (params.isDecisive) return 720;
  return 300;
}

