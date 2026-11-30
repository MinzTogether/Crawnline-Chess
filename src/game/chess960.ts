import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square } from 'chess.js';
import type { MoveRecord } from '../types/chess';
import { BOARD_FILES, fenToBoardMap, type BoardMap } from './customPosition';

export interface Chess960CastlingRights {
  wK: number | null;
  wQ: number | null;
  bK: number | null;
  bQ: number | null;
}

export interface Chess960Position {
  id: number;
  backRank: PieceSymbol[];
  fen: string;
  shredderFen: string;
  castlingRights: Chess960CastlingRights;
}

export interface Chess960MoveResult {
  fenAfter: string;
  shredderFenAfter: string;
  castlingRightsAfter: Chess960CastlingRights;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  color: Color;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  isCastle: boolean;
  isCapture: boolean;
  isPromotion: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
}

export interface Chess960LegalTarget {
  targetSquare: Square;
  isCapture: boolean;
  isPromotion: boolean;
  isCastle: boolean;
  castleSide?: 'k' | 'q';
  castleRookSquare?: Square;
}

const KNIGHT_COMBINATIONS: readonly [number, number][] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [1, 2],
  [1, 3],
  [1, 4],
  [2, 3],
  [2, 4],
  [3, 4],
];

export function getChess960BackRank(id: number): PieceSymbol[] {
  const normalized = ((Math.floor(id) % 960) + 960) % 960;
  const rank: (PieceSymbol | null)[] = Array(8).fill(null);

  const b1 = normalized % 4;
  let n = Math.floor(normalized / 4);
  rank[b1 * 2 + 1] = 'b';

  const b2 = n % 4;
  n = Math.floor(n / 4);
  rank[b2 * 2] = 'b';

  const q = n % 6;
  n = Math.floor(n / 6);
  let emptyIdx = 0;
  for (let i = 0; i < 8; i++) {
    if (rank[i] === null) {
      if (emptyIdx === q) {
        rank[i] = 'q';
        break;
      }
      emptyIdx += 1;
    }
  }

  const [n1, n2] = KNIGHT_COMBINATIONS[n % 10];
  emptyIdx = 0;
  for (let i = 0; i < 8; i++) {
    if (rank[i] === null) {
      if (emptyIdx === n1 || emptyIdx === n2) {
        rank[i] = 'n';
      }
      emptyIdx += 1;
    }
  }

  const rkr: PieceSymbol[] = ['r', 'k', 'r'];
  let rkrIdx = 0;
  for (let i = 0; i < 8; i++) {
    if (rank[i] === null) {
      rank[i] = rkr[rkrIdx++];
    }
  }

  return rank as PieceSymbol[];
}

export function isStandardBackRank(backRank: PieceSymbol[]): boolean {
  const std: PieceSymbol[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  return backRank.length === 8 && backRank.every((p, i) => p === std[i]);
}

export function formatShredderCastling(rights: Chess960CastlingRights): string {
  let out = '';
  if (rights.wK !== null) out += BOARD_FILES[rights.wK].toUpperCase();
  if (rights.wQ !== null) out += BOARD_FILES[rights.wQ].toUpperCase();
  if (rights.bK !== null) out += BOARD_FILES[rights.bK];
  if (rights.bQ !== null) out += BOARD_FILES[rights.bQ];
  return out || '-';
}

export function toShredderFen(fen: string, rights: Chess960CastlingRights): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return fen;
  parts[2] = formatShredderCastling(rights);
  return parts.join(' ');
}

export function createChess960Position(id?: number, rng: () => number = Math.random): Chess960Position {
  let resolvedId: number;
  if (typeof id === 'number' && Number.isFinite(id)) {
    resolvedId = ((Math.floor(id) % 960) + 960) % 960;
  } else {
    let candidate = Math.floor(rng() * 960);
    if (candidate === 518) {
      candidate = (candidate + 1 + Math.floor(rng() * 958)) % 960;
    }
    resolvedId = candidate;
  }

  const backRank = getChess960BackRank(resolvedId);
  const rookFiles: number[] = [];
  backRank.forEach((p, idx) => {
    if (p === 'r') rookFiles.push(idx);
  });

  const castlingRights: Chess960CastlingRights = {
    wQ: rookFiles[0] ?? null,
    wK: rookFiles[1] ?? null,
    bQ: rookFiles[0] ?? null,
    bK: rookFiles[1] ?? null,
  };

  const blackRow = backRank.join('');
  const whiteRow = blackRow.toUpperCase();
  const baseFen = `${blackRow}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRow} w - - 0 1`;
  const shredderFen = toShredderFen(baseFen, castlingRights);

  return {
    id: resolvedId,
    backRank,
    fen: baseFen,
    shredderFen,
    castlingRights,
  };
}

export interface ParsedShredderFen {
  ok: true;
  fen: string;
  shredderFen: string;
  castlingRights: Chess960CastlingRights;
  isChess960Castling: boolean;
}

export function parseShredderFen(input: string): ParsedShredderFen | { ok: false; error: string } {
  const trimmed = input.trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length < 4 || parts.length > 6 || !parts[0].includes('/')) {
    return { ok: false, error: 'Invalid FEN notation. Check piece placement and turn fields.' };
  }

  const rawCastling = parts[2];
  if (rawCastling !== '-' && !/^[A-Ha-hKQkq]+$/.test(rawCastling)) {
    return { ok: false, error: 'Invalid FEN castling field.' };
  }

  const normalizedParts = [
    parts[0],
    parts[1],
    '-',
    parts[3] || '-',
    parts[4] || '0',
    parts[5] || '1',
  ];
  const safeFenCandidate = normalizedParts.join(' ');

  let chess: Chess;
  try {
    chess = new Chess(safeFenCandidate);
  } catch {
    return { ok: false, error: 'Invalid FEN notation. Check piece placement and turn fields.' };
  }

  const safeFen = chess.fen();
  const rights: Chess960CastlingRights = { wK: null, wQ: null, bK: null, bQ: null };
  const hasShredderLetters = /[A-Ha-h]/.test(rawCastling);

  const wKingSq = findKingSquare(chess, 'w');
  const bKingSq = findKingSquare(chess, 'b');
  const wKingFile = wKingSq && wKingSq[1] === '1' ? fileIndex(wKingSq) : null;
  const bKingFile = bKingSq && bKingSq[1] === '8' ? fileIndex(bKingSq) : null;

  const findOutermostRook = (color: Color, side: 'k' | 'q', kingFile: number | null): number | null => {
    if (kingFile === null) return null;
    const rank: '1' | '8' = color === 'w' ? '1' : '8';
    if (side === 'k') {
      for (let f = 7; f > kingFile; f--) {
        const p = chess.get(makeSquare(f, rank));
        if (p && p.type === 'r' && p.color === color) return f;
      }
    } else {
      for (let f = 0; f < kingFile; f++) {
        const p = chess.get(makeSquare(f, rank));
        if (p && p.type === 'r' && p.color === color) return f;
      }
    }
    return null;
  };

  if (rawCastling !== '-') {
    for (const ch of rawCastling) {
      if (ch === 'K') {
        rights.wK = findOutermostRook('w', 'k', wKingFile);
      } else if (ch === 'Q') {
        rights.wQ = findOutermostRook('w', 'q', wKingFile);
      } else if (ch === 'k') {
        rights.bK = findOutermostRook('b', 'k', bKingFile);
      } else if (ch === 'q') {
        rights.bQ = findOutermostRook('b', 'q', bKingFile);
      } else if (ch >= 'A' && ch <= 'H') {
        const f = ch.charCodeAt(0) - 65;
        const p = chess.get(makeSquare(f, '1'));
        if (wKingFile !== null && p && p.type === 'r' && p.color === 'w') {
          if (f > wKingFile) rights.wK = f;
          else if (f < wKingFile) rights.wQ = f;
        }
      } else if (ch >= 'a' && ch <= 'h') {
        const f = ch.charCodeAt(0) - 97;
        const p = chess.get(makeSquare(f, '8'));
        if (bKingFile !== null && p && p.type === 'r' && p.color === 'b') {
          if (f > bKingFile) rights.bK = f;
          else if (f < bKingFile) rights.bQ = f;
        }
      }
    }
  }

  const hasNonStandardCastleCoords =
    (rights.wK !== null && (wKingFile !== 4 || rights.wK !== 7)) ||
    (rights.wQ !== null && (wKingFile !== 4 || rights.wQ !== 0)) ||
    (rights.bK !== null && (bKingFile !== 4 || rights.bK !== 7)) ||
    (rights.bQ !== null && (bKingFile !== 4 || rights.bQ !== 0));

  return {
    ok: true,
    fen: safeFen,
    shredderFen: toShredderFen(safeFen, rights),
    castlingRights: rights,
    isChess960Castling: hasShredderLetters || hasNonStandardCastleCoords,
  };
}

function fileIndex(sq: Square): number {
  return sq.charCodeAt(0) - 97;
}

function makeSquare(fileIdx: number, rank: '1' | '8'): Square {
  return `${BOARD_FILES[fileIdx]}${rank}` as Square;
}

function findKingSquare(chess: Chess, color: Color): Square | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k' && cell.color === color) {
        return cell.square;
      }
    }
  }
  return null;
}

function boardMapToPiecePlacement(board: BoardMap): string {
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;
  return ranks
    .map((rank) => {
      let row = '';
      let empty = 0;
      for (const file of BOARD_FILES) {
        const piece = board[`${file}${rank}` as Square];
        if (!piece) {
          empty += 1;
        } else {
          if (empty > 0) {
            row += String(empty);
            empty = 0;
          }
          row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
        }
      }
      if (empty > 0) row += String(empty);
      return row;
    })
    .join('/');
}

export function canCastleChess960(
  fen: string,
  rights: Chess960CastlingRights,
  side: 'k' | 'q'
): {
  legal: boolean;
  kingFrom?: Square;
  rookFrom?: Square;
  kingTo?: Square;
  rookTo?: Square;
  fenAfter?: string;
} {
  const chess = new Chess(fen);
  const color = chess.turn();
  const rank: '1' | '8' = color === 'w' ? '1' : '8';
  const opponent: Color = color === 'w' ? 'b' : 'w';

  const rookFile = color === 'w' ? (side === 'k' ? rights.wK : rights.wQ) : side === 'k' ? rights.bK : rights.bQ;
  if (rookFile === null) return { legal: false };

  const kingFrom = findKingSquare(chess, color);
  if (!kingFrom || kingFrom[1] !== rank) return { legal: false };

  const rookFrom = makeSquare(rookFile, rank);
  const rookPiece = chess.get(rookFrom);
  if (!rookPiece || rookPiece.type !== 'r' || rookPiece.color !== color) {
    return { legal: false };
  }

  const kFromFile = fileIndex(kingFrom);
  if (side === 'k' && rookFile <= kFromFile) return { legal: false };
  if (side === 'q' && rookFile >= kFromFile) return { legal: false };

  const kToFile = side === 'k' ? 6 : 2;
  const rToFile = side === 'k' ? 5 : 3;
  const kingTo = makeSquare(kToFile, rank);
  const rookTo = makeSquare(rToFile, rank);

  const minFile = Math.min(kFromFile, kToFile, rookFile, rToFile);
  const maxFile = Math.max(kFromFile, kToFile, rookFile, rToFile);
  for (let f = minFile; f <= maxFile; f++) {
    if (f === kFromFile || f === rookFile) continue;
    const sq = makeSquare(f, rank);
    if (chess.get(sq)) {
      return { legal: false };
    }
  }

  const kMin = Math.min(kFromFile, kToFile);
  const kMax = Math.max(kFromFile, kToFile);
  for (let f = kMin; f <= kMax; f++) {
    const sq = makeSquare(f, rank);
    if (chess.isAttacked(sq, opponent)) {
      return { legal: false };
    }
  }

  const parts = fen.trim().split(/\s+/);
  const board = fenToBoardMap(fen);
  delete board[kingFrom];
  delete board[rookFrom];
  board[kingTo] = { type: 'k', color };
  board[rookTo] = { type: 'r', color };

  const nextTurn: Color = opponent;
  const halfMove = (parseInt(parts[4] || '0', 10) || 0) + 1;
  const fullMove = (parseInt(parts[5] || '1', 10) || 1) + (color === 'b' ? 1 : 0);
  const fenAfter = `${boardMapToPiecePlacement(board)} ${nextTurn} - - ${halfMove} ${fullMove}`;

  try {
    const afterChess = new Chess(fenAfter);
    if (afterChess.isAttacked(kingTo, opponent)) {
      return { legal: false };
    }
    return {
      legal: true,
      kingFrom,
      rookFrom,
      kingTo,
      rookTo,
      fenAfter: afterChess.fen(),
    };
  } catch {
    return { legal: false };
  }
}

export function hasLegalChess960Castling(
  fen: string,
  rights: Chess960CastlingRights | null | undefined
): boolean {
  if (!rights) return false;
  return (
    canCastleChess960(fen, rights, 'k').legal ||
    canCastleChess960(fen, rights, 'q').legal
  );
}

export function hasLegalChess960Move(
  fen: string,
  rights: Chess960CastlingRights | null | undefined
): boolean {
  try {
    const chess = new Chess(fen);
    if (chess.moves().length > 0) return true;
  } catch {
    return false;
  }
  return hasLegalChess960Castling(fen, rights);
}

export function updateChess960CastlingRights(
  rights: Chess960CastlingRights,
  moverColor: Color,
  pieceMoved: PieceSymbol,
  from: Square,
  to: Square
): Chess960CastlingRights {
  const next: Chess960CastlingRights = { ...rights };

  if (pieceMoved === 'k') {
    if (moverColor === 'w') {
      next.wK = null;
      next.wQ = null;
    } else {
      next.bK = null;
      next.bQ = null;
    }
  }

  const checkSquare = (sq: Square) => {
    if (sq[1] === '1') {
      const f = fileIndex(sq);
      if (next.wK === f) next.wK = null;
      if (next.wQ === f) next.wQ = null;
    } else if (sq[1] === '8') {
      const f = fileIndex(sq);
      if (next.bK === f) next.bK = null;
      if (next.bQ === f) next.bQ = null;
    }
  };

  checkSquare(from);
  checkSquare(to);

  return next;
}

export function getChess960LegalTargets(
  fen: string,
  rights: Chess960CastlingRights,
  from: Square
): Map<Square, Chess960LegalTarget> {
  const map = new Map<Square, Chess960LegalTarget>();
  const chess = new Chess(fen);
  const piece = chess.get(from);
  if (!piece || piece.color !== chess.turn()) return map;

  const stdMoves = chess.moves({ square: from, verbose: true });
  for (const m of stdMoves) {
    if (m.flags.includes('k') || m.flags.includes('q')) continue;
    map.set(m.to, {
      targetSquare: m.to,
      isCapture: Boolean(m.captured) || m.flags.includes('e'),
      isPromotion: m.flags.includes('p'),
      isCastle: false,
    });
  }

  if (piece.type === 'k') {
    for (const side of ['k', 'q'] as const) {
      const check = canCastleChess960(fen, rights, side);
      if (!check.legal || !check.kingFrom || !check.rookFrom || !check.kingTo) continue;
      if (check.kingFrom !== from) continue;

      map.set(check.rookFrom, {
        targetSquare: check.rookFrom,
        isCapture: false,
        isPromotion: false,
        isCastle: true,
        castleSide: side,
        castleRookSquare: check.rookFrom,
      });

      if (check.kingTo !== from && check.kingTo !== check.rookFrom && !map.has(check.kingTo)) {
        map.set(check.kingTo, {
          targetSquare: check.kingTo,
          isCapture: false,
          isPromotion: false,
          isCastle: true,
          castleSide: side,
          castleRookSquare: check.rookFrom,
        });
      }
    }
  }

  return map;
}

export function applyChess960Move(
  fen: string,
  rights: Chess960CastlingRights,
  from: Square,
  to: Square,
  promotion?: PieceSymbol
): Chess960MoveResult | null {
  const chess = new Chess(fen);
  const piece = chess.get(from);
  if (!piece || piece.color !== chess.turn()) return null;

  if (piece.type === 'k') {
    const targets = getChess960LegalTargets(fen, rights, from);
    const chosen = targets.get(to);
    if (chosen?.isCastle && chosen.castleSide) {
      const check = canCastleChess960(fen, rights, chosen.castleSide);
      if (!check.legal || !check.fenAfter || !check.kingFrom || !check.rookFrom || !check.kingTo) {
        return null;
      }

      const nextRights = updateChess960CastlingRights(rights, piece.color, 'k', check.kingFrom, check.rookFrom);
      const afterChess = new Chess(check.fenAfter);
      const isCheckmate = afterChess.isCheckmate();
      const isCheck = afterChess.inCheck();
      const canOpponentCastle =
        canCastleChess960(check.fenAfter, nextRights, 'k').legal ||
        canCastleChess960(check.fenAfter, nextRights, 'q').legal;
      const isDraw =
        afterChess.isInsufficientMaterial() ||
        afterChess.isDrawByFiftyMoves() ||
        (afterChess.isStalemate() && !canOpponentCastle);
      const suffix = isCheckmate ? '#' : isCheck ? '+' : '';
      const san = `${chosen.castleSide === 'k' ? 'O-O' : 'O-O-O'}${suffix}`;

      return {
        fenAfter: check.fenAfter,
        shredderFenAfter: toShredderFen(check.fenAfter, nextRights),
        castlingRightsAfter: nextRights,
        san,
        uci: `${check.kingFrom}${check.rookFrom}`,
        from: check.kingFrom,
        to: check.kingTo,
        piece: 'k',
        color: piece.color,
        isCastle: true,
        isCapture: false,
        isPromotion: false,
        isCheck,
        isCheckmate,
        isDraw,
      };
    }
  }

  let played;
  try {
    played = chess.move({ from, to, promotion: promotion ?? 'q' });
  } catch {
    return null;
  }
  if (!played) return null;

  const fenAfter = chess.fen();
  const nextRights = updateChess960CastlingRights(rights, played.color, played.piece, played.from, played.to);
  const canOpponentCastle =
    canCastleChess960(fenAfter, nextRights, 'k').legal ||
    canCastleChess960(fenAfter, nextRights, 'q').legal;
  const isDraw =
    chess.isInsufficientMaterial() ||
    chess.isDrawByFiftyMoves() ||
    (chess.isStalemate() && !canOpponentCastle);

  return {
    fenAfter,
    shredderFenAfter: toShredderFen(fenAfter, nextRights),
    castlingRightsAfter: nextRights,
    san: played.san,
    uci: `${played.from}${played.to}${played.promotion ?? ''}`,
    from: played.from,
    to: played.to,
    piece: played.piece,
    color: played.color,
    captured: played.captured ?? (played.flags.includes('e') ? 'p' : undefined),
    promotion: played.promotion,
    isCastle: false,
    isCapture: Boolean(played.captured) || played.flags.includes('e'),
    isPromotion: played.flags.includes('p'),
    isCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    isDraw,
  };
}

export function applyChess960SanMove(
  fen: string,
  rights: Chess960CastlingRights,
  sanToken: string
): Chess960MoveResult | null {
  const cleaned = sanToken.trim().replace(/[!?]+$/g, '');
  if (!cleaned) return null;

  const castleBase = cleaned.replace(/[+#]+$/g, '');
  if (castleBase === 'O-O-O' || castleBase === '0-0-0') {
    const check = canCastleChess960(fen, rights, 'q');
    if (!check.legal || !check.kingFrom || !check.rookFrom) return null;
    return applyChess960Move(fen, rights, check.kingFrom, check.rookFrom);
  }
  if (castleBase === 'O-O' || castleBase === '0-0') {
    const check = canCastleChess960(fen, rights, 'k');
    if (!check.legal || !check.kingFrom || !check.rookFrom) return null;
    return applyChess960Move(fen, rights, check.kingFrom, check.rookFrom);
  }

  const chess = new Chess(fen);
  let played;
  try {
    played = chess.move(cleaned);
  } catch {
    return null;
  }
  if (!played) return null;

  const fenAfter = chess.fen();
  const nextRights = updateChess960CastlingRights(rights, played.color, played.piece, played.from, played.to);
  const canOpponentCastle =
    canCastleChess960(fenAfter, nextRights, 'k').legal ||
    canCastleChess960(fenAfter, nextRights, 'q').legal;
  const isDraw =
    chess.isInsufficientMaterial() ||
    chess.isDrawByFiftyMoves() ||
    (chess.isStalemate() && !canOpponentCastle);

  return {
    fenAfter,
    shredderFenAfter: toShredderFen(fenAfter, nextRights),
    castlingRightsAfter: nextRights,
    san: played.san,
    uci: `${played.from}${played.to}${played.promotion ?? ''}`,
    from: played.from,
    to: played.to,
    piece: played.piece,
    color: played.color,
    captured: played.captured ?? (played.flags.includes('e') ? 'p' : undefined),
    promotion: played.promotion,
    isCastle: false,
    isCapture: Boolean(played.captured) || played.flags.includes('e'),
    isPromotion: played.flags.includes('p'),
    isCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    isDraw,
  };
}

function extractPgnSanTokens(movetext: string): string[] {
  let stripped = movetext.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let prev = '';
  while (stripped !== prev) {
    prev = stripped;
    stripped = stripped.replace(/\([^()]*\)/g, ' ');
  }
  const rawTokens = stripped
    .replace(/\$\d+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const moves: string[] = [];
  for (const token of rawTokens) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) break;
    const withoutNum = token.replace(/^\d+\.+/g, '');
    if (!withoutNum || /^\.+$/.test(withoutNum)) continue;
    moves.push(withoutNum);
  }
  return moves;
}

export function parseChess960Pgn(input: string): {
  ok: true;
  initialFen: string;
  initialShredderFen: string;
  initialChess960Rights: Chess960CastlingRights;
  moves: MoveRecord[];
  variant: 'Chess960';
} | {
  ok: false;
  error: string;
} {
  const headers: Record<string, string> = {};
  const headerRegex = /^\s*\[([A-Za-z0-9_]+)\s+"([^"]*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(input)) !== null) {
    headers[match[1]] = match[2];
  }

  const body = input.replace(/^\s*\[[^\]]*\]\s*$/gm, '').trim();
  const rawFen = headers['FEN'];
  let curFen: string;
  let initialShredderFen: string;
  let curRights: Chess960CastlingRights;

  if (rawFen) {
    const parsedFen = parseShredderFen(rawFen);
    if (!parsedFen.ok) {
      return { ok: false, error: parsedFen.error };
    }
    curFen = parsedFen.fen;
    initialShredderFen = parsedFen.shredderFen;
    curRights = parsedFen.castlingRights;
  } else {
    const std518 = createChess960Position(518);
    curFen = std518.fen;
    initialShredderFen = std518.shredderFen;
    curRights = std518.castlingRights;
  }

  const initialFen = curFen;
  const initialChess960Rights: Chess960CastlingRights = { ...curRights };
  const tokens = extractPgnSanTokens(body);
  const records: MoveRecord[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const fenBefore = curFen;
    const moveNumber = parseInt(fenBefore.split(' ')[5] || '1', 10) || Math.floor(i / 2) + 1;
    const applied = applyChess960SanMove(curFen, curRights, token);
    if (!applied) {
      return { ok: false, error: `Invalid Chess960 PGN move "${token}" at ply ${i + 1}.` };
    }
    records.push({
      ply: i + 1,
      moveNumber,
      color: applied.color,
      san: applied.san,
      uci: applied.uci,
      from: applied.from,
      to: applied.to,
      piece: applied.piece,
      captured: applied.captured,
      promotion: applied.promotion,
      fenBefore,
      fenAfter: applied.fenAfter,
      engineFenAfter: applied.shredderFenAfter,
      castlingRights960: applied.castlingRightsAfter,
    });
    curFen = applied.fenAfter;
    curRights = applied.castlingRightsAfter;
  }

  return {
    ok: true,
    initialFen,
    initialShredderFen,
    initialChess960Rights,
    moves: records,
    variant: 'Chess960',
  };
}

export function uciLineToSan960(
  fen: string,
  rights: Chess960CastlingRights,
  uciMoves: string[],
  maxMoves = 10
): string[] {
  let curFen = fen;
  let curRights = rights;
  const sanMoves: string[] = [];

  for (const uci of uciMoves.slice(0, maxMoves)) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promo = uci.length === 5 ? (uci[4] as PieceSymbol) : undefined;
    const applied = applyChess960Move(curFen, curRights, from, to, promo);
    if (!applied) break;
    sanMoves.push(applied.san);
    curFen = applied.fenAfter;
    curRights = applied.castlingRightsAfter;
  }

  return sanMoves;
}
