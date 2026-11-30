import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { Color, PieceSymbol, Square } from 'chess.js';
import {
  BOARD_THEMES,
  type BoardArrow,
  type BoardThemeId,
  type EvalScore,
} from '../types/chess';
import type { PieceStyleId } from '../types/preferences';
import { getChess960LegalTargets, type Chess960CastlingRights } from '../game/chess960';
import { stripCastlingRights } from '../game/chessLogic';
import {
  computeMoveAnimation,
  resolveBoardOutcomeAnimation,
  type BoardLastMoveInfo,
  type BoardOutcomeInput,
} from '../game/moveAnimation';
import { ChessPiece } from './ChessPieces';
import { EvalBar } from './EvalBar';
import { MoveBadge } from './MoveBadge';
import { useI18n } from '../i18n/LanguageContext';

const CAPTURE_SHARDS = [
  { x: '-26px', y: '-22px', rot: '-42deg' },
  { x: '26px', y: '-22px', rot: '42deg' },
  { x: '-30px', y: '8px', rot: '-75deg' },
  { x: '30px', y: '8px', rot: '75deg' },
  { x: '-16px', y: '26px', rot: '-120deg' },
  { x: '16px', y: '26px', rot: '120deg' },
] as const;

const CHECKMATE_SPARKS = [
  { x: '0px', y: '-40px', rot: '0deg', gold: true },
  { x: '30px', y: '-28px', rot: '42deg', gold: false },
  { x: '42px', y: '2px', rot: '88deg', gold: true },
  { x: '28px', y: '30px', rot: '132deg', gold: false },
  { x: '0px', y: '40px', rot: '180deg', gold: true },
  { x: '-28px', y: '30px', rot: '-132deg', gold: false },
  { x: '-42px', y: '2px', rot: '-88deg', gold: true },
  { x: '-30px', y: '-28px', rot: '-42deg', gold: false },
] as const;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

interface ChessBoardProps {
  fen: string;
  orientation: Color;
  themeId: BoardThemeId;
  pieceStyle?: PieceStyleId;
  interactive: boolean;
  allowedTurn?: Color | 'both';
  lastMove?: BoardLastMoveInfo | null;
  engineArrows: BoardArrow[];
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showEvalBar: boolean;
  evalScore: EvalScore | null;
  evalDepth?: number;
  evalStabilizing?: boolean;
  allowCastling?: boolean;
  chess960Rights?: Chess960CastlingRights | null;
  boardOutcome?: BoardOutcomeInput | null;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
}

function squareToBoardCoords(sq: Square, orientation: Color): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankNum = parseInt(sq[1], 10); // 1..8
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? 8 - rankNum : rankNum - 1;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export const ChessBoard: React.FC<ChessBoardProps> = React.memo(({
  fen,
  orientation,
  themeId,
  pieceStyle = 'classic',
  interactive,
  allowedTurn = 'both',
  lastMove,
  engineArrows,
  showCoordinates,
  showLegalMoves,
  showEvalBar,
  evalScore,
  evalDepth = 0,
  evalStabilizing = false,
  allowCastling = true,
  chess960Rights = null,
  boardOutcome = null,
  onMove,
}) => {
  const { t } = useI18n();
  const theme = BOARD_THEMES[themeId] ?? BOARD_THEMES.tournament;
  const boardRef = useRef<HTMLDivElement>(null);

  const fenPlacement = useMemo(() => fen.split(' ')[0], [fen]);

  // Compute rich move animation geometry: primary glide, motion trail, castling rook sync, capture ghost & knockback
  const moveAnim = useMemo(
    () =>
      computeMoveAnimation({
        lastMove,
        orientation,
        fenAfter: fen,
        pieceContainerPct: 88,
      }),
    [lastMove, orientation, fen]
  );

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [draggingFrom, setDraggingFrom] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square; color: Color } | null>(null);

  // Refs for zero-rerender, GPU-composited piece dragging
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const boardRectRef = useRef<DOMRect | null>(null);
  const dragCoordsRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // User right-click annotations (like Chess.com!)
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [markedSquares, setMarkedSquares] = useState<Set<Square>>(new Set());
  const rightDragStartRef = useRef<Square | null>(null);
  const suppressNextClickRef = useRef(false);

  const effectiveFen = useMemo(
    () => (allowCastling ? fen : stripCastlingRights(fen, 'both')),
    [fen, allowCastling]
  );

  // Reset transient selection, drag, promotion, and annotation state whenever the board position changes
  useEffect(() => {
    setSelectedSquare(null);
    setDraggingFrom(null);
    boardRectRef.current = null;
    setPendingPromotion(null);
    setUserArrows([]);
    setMarkedSquares(new Set());
    rightDragStartRef.current = null;
    suppressNextClickRef.current = false;
  }, [effectiveFen]);

  // Clear active drag, selection, or promotion modal if the board becomes non-interactive (pause/timeout/gameover)
  useEffect(() => {
    if (!interactive) {
      setSelectedSquare(null);
      setDraggingFrom(null);
      boardRectRef.current = null;
      setPendingPromotion(null);
    }
  }, [interactive]);

  const chess = useMemo(() => {
    try {
      return new Chess(effectiveFen);
    } catch {
      return new Chess();
    }
  }, [effectiveFen]);
  const turn = chess.turn();
  const inCheck = chess.inCheck();

  // Single-pass piece lookup table per position (avoids 64x chess.get() calls per render)
  const boardPieceMap = useMemo(() => {
    const map = new Map<Square, { type: PieceSymbol; color: Color }>();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece) {
          map.set(piece.square, { type: piece.type, color: piece.color });
        }
      }
    }
    return map;
  }, [chess]);

  // Locate king square if in check
  const checkedKingSquare = useMemo<Square | null>(() => {
    if (!inCheck) return null;
    for (const [sq, piece] of boardPieceMap) {
      if (piece.type === 'k' && piece.color === turn) {
        return sq;
      }
    }
    return null;
  }, [boardPieceMap, inCheck, turn]);

  // Resolve Checkmate & Dead/Defeated King animation state (works across live games, Chess960, & review/history)
  const outcomeAnim = useMemo(
    () =>
      resolveBoardOutcomeAnimation({
        chess,
        fen: effectiveFen,
        orientation,
        lastMove,
        boardOutcome,
      }),
    [chess, effectiveFen, orientation, lastMove, boardOutcome]
  );

  // Compute legal destinations for the selected or dragged piece
  const activeSource = draggingFrom ?? selectedSquare;
  const legalTargets = useMemo(() => {
    const map = new Map<Square, { isCapture: boolean; isPromotion: boolean; isCastle?: boolean }>();
    if (!activeSource || !interactive) return map;
    if (allowedTurn !== 'both' && turn !== allowedTurn) return map;

    if (chess960Rights) {
      const targets960 = getChess960LegalTargets(effectiveFen, chess960Rights, activeSource);
      targets960.forEach((meta, targetSq) => {
        map.set(targetSq, {
          isCapture: meta.isCapture,
          isPromotion: meta.isPromotion,
          isCastle: meta.isCastle,
        });
      });
      return map;
    }

    const moves = chess.moves({ square: activeSource, verbose: true });
    for (const m of moves) {
      map.set(m.to, {
        isCapture: Boolean(m.captured) || m.flags.includes('e'),
        isPromotion: m.flags.includes('p'),
      });
    }
    return map;
  }, [activeSource, chess, effectiveFen, chess960Rights, interactive, allowedTurn, turn]);

  const orderedRanks = useMemo(() => (orientation === 'w' ? RANKS : [...RANKS].reverse()), [orientation]);
  const orderedFiles = useMemo(() => (orientation === 'w' ? FILES : [...FILES].reverse()), [orientation]);

  const canControlPiece = (pieceColor: Color) => {
    if (!interactive) return false;
    if (pieceColor !== turn) return false;
    if (allowedTurn !== 'both' && pieceColor !== allowedTurn) return false;
    return true;
  };

  const attemptMove = (from: Square, to: Square) => {
    const piece = chess.get(from);
    if (!piece) return false;

    let isPromotion = false;
    if (chess960Rights) {
      const targets960 = getChess960LegalTargets(effectiveFen, chess960Rights, from);
      const targetMeta = targets960.get(to);
      if (!targetMeta) return false;
      isPromotion = targetMeta.isPromotion;
    } else {
      const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
      if (legal.length === 0) return false;
      isPromotion = legal.some((m) => m.flags.includes('p'));
    }

    if (isPromotion) {
      setPendingPromotion({ from, to, color: piece.color });
      setSelectedSquare(null);
      setDraggingFrom(null);
      boardRectRef.current = null;
      return true;
    }

    const ok = onMove(from, to);
    if (ok) {
      setSelectedSquare(null);
      setUserArrows([]);
      setMarkedSquares(new Set());
    }
    return ok;
  };

  const getSquareFromPointer = (clientX: number, clientY: number, cachedRect?: DOMRect | null): Square | null => {
    const rect = cachedRect ?? boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
    const col = Math.floor((relX / rect.width) * 8);
    const row = Math.floor((relY / rect.height) * 8);
    const file = orderedFiles[col];
    const rank = orderedRanks[row];
    return `${file}${rank}` as Square;
  };

  const handleSquareClick = (sq: Square) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (pendingPromotion) return;

    // Clear right-click highlights on normal left click
    if (userArrows.length > 0 || markedSquares.size > 0) {
      setUserArrows([]);
      setMarkedSquares(new Set());
    }

    if (selectedSquare && legalTargets.has(sq)) {
      attemptMove(selectedSquare, sq);
      return;
    }

    const piece = chess.get(sq);
    if (piece && canControlPiece(piece.color)) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent, sq: Square) => {
    if (e.button === 2) {
      rightDragStartRef.current = sq;
      return;
    }
    if (e.button !== 0 || pendingPromotion) return;

    // When the King is already selected and the user clicks their own Rook to castle in Chess960,
    // let handleSquareClick execute castling without initiating a rook drag.
    if (selectedSquare && legalTargets.get(sq)?.isCastle) {
      return;
    }

    const piece = boardPieceMap.get(sq);
    if (piece && canControlPiece(piece.color)) {
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect) {
        boardRectRef.current = rect;
        dragCoordsRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        setDraggingFrom(sq);
      }
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (!draggingFrom) return;
    const rect = boardRectRef.current ?? boardRef.current?.getBoundingClientRect() ?? null;
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    dragCoordsRef.current = { x, y };
    if (dragGhostRef.current) {
      dragGhostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent) => {
    if (e.button === 2 && rightDragStartRef.current) {
      const startSq = rightDragStartRef.current;
      rightDragStartRef.current = null;
      const endSq = getSquareFromPointer(e.clientX, e.clientY);
      if (!endSq) return;

      if (startSq === endSq) {
        setMarkedSquares((prev) => {
          const next = new Set(prev);
          if (next.has(endSq)) next.delete(endSq);
          else next.add(endSq);
          return next;
        });
      } else {
        setUserArrows((prev) => {
          const exists = prev.some((a) => a.from === startSq && a.to === endSq);
          if (exists) {
            return prev.filter((a) => !(a.from === startSq && a.to === endSq));
          }
          return [...prev, { from: startSq, to: endSq, color: 'rgba(240, 152, 34, 0.86)', kind: 'user' }];
        });
      }
      return;
    }

    if (!draggingFrom) return;
    const fromSq = draggingFrom;
    const targetSq = getSquareFromPointer(e.clientX, e.clientY, boardRectRef.current);
    boardRectRef.current = null;
    setDraggingFrom(null);

    if (targetSq && targetSq !== fromSq) {
      const moved = attemptMove(fromSq, targetSq);
      if (!moved) {
        setSelectedSquare(fromSq);
        suppressNextClickRef.current = true;
      }
    }
  };

  const allArrows = useMemo(() => [...engineArrows, ...userArrows], [engineArrows, userArrows]);

  const draggedPiece = draggingFrom ? boardPieceMap.get(draggingFrom) ?? null : null;

  return (
    <div className="flex items-stretch gap-2.5 w-full select-none">
      {/* Upgraded & Stabilized Vertical Stockfish Evaluation Bar */}
      {showEvalBar && (
        <EvalBar
          score={evalScore}
          orientation={orientation}
          depth={evalDepth}
          isStabilizing={evalStabilizing}
        />
      )}

      {/* Main 8x8 Chessboard Container */}
      <div
        ref={boardRef}
        data-testid="chess-board"
        data-outcome-kind={outcomeAnim?.kind ?? undefined}
        className={`relative aspect-square w-full rounded-[5px] overflow-hidden shadow-[0_14px_38px_rgba(0,0,0,0.48)] ring-1 ring-white/[0.08] touch-none ${
          outcomeAnim?.kind === 'checkmate' ? 'anim-board-checkmate-shake' : ''
        }`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerLeave={() => {
          rightDragStartRef.current = null;
          boardRectRef.current = null;
          if (draggingFrom) {
            setDraggingFrom(null);
          }
        }}
        onPointerCancel={() => {
          rightDragStartRef.current = null;
          boardRectRef.current = null;
          if (draggingFrom) {
            setDraggingFrom(null);
          }
        }}
      >
        <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
          {orderedRanks.map((rank, rowIdx) =>
            orderedFiles.map((file, colIdx) => {
              const sq = `${file}${rank}` as Square;
              const isLight = (FILES.indexOf(file) + parseInt(rank, 10)) % 2 === 1;
              const piece = boardPieceMap.get(sq);
              const isSelected = selectedSquare === sq || draggingFrom === sq;
              const isLastFrom = lastMove?.from === sq;
              const isLastTo = lastMove?.to === sq;
              const isMarked = markedSquares.has(sq);
              const targetMeta = legalTargets.get(sq);
              const isCheckedKing = checkedKingSquare === sq;
              const isDefeatedKing = outcomeAnim?.defeatedKingSquare === sq;
              const isWinnerKing = outcomeAnim?.winnerKingSquare === sq;

              let bg = isLight ? theme.light : theme.dark;
              if (isLastFrom || isLastTo) {
                bg = isLight ? theme.lastMoveLight : theme.lastMoveDark;
              }
              if (isSelected) {
                bg = isLight ? theme.selectedLight : theme.selectedDark;
              }

              const coordColor = isLight ? theme.coordLight : theme.coordDark;
              const moveClassification = isLastTo && lastMove?.classification ? lastMove.classification : null;

              const pieceLabel = piece
                ? `${piece.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[piece.type]}`
                : 'empty';

              return (
                <button
                  key={sq}
                  type="button"
                  data-square={sq}
                  data-dead-king={isDefeatedKing ? 'true' : undefined}
                  aria-label={`Square ${sq}, ${pieceLabel}`}
                  onClick={() => handleSquareClick(sq)}
                  onPointerDown={(e) => handlePointerDown(e, sq)}
                  className="relative w-full h-full p-0 border-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80 flex items-center justify-center cursor-pointer"
                  style={{ backgroundColor: bg }}
                >
                  {/* Right-click tactical square highlight */}
                  {isMarked && (
                    <span
                      className="absolute inset-0 pointer-events-none"
                      style={{ backgroundColor: 'rgba(224, 79, 79, 0.52)' }}
                    />
                  )}

                  {/* King in check radial glow (superseded by KO spotlight when checkmated) */}
                  {isCheckedKing && !isDefeatedKing && (
                    <span
                      className="absolute inset-0 pointer-events-none anim-check-pulse"
                      style={{
                        background:
                          'radial-gradient(circle at center, rgba(224,48,48,0.88) 0%, rgba(224,48,48,0.5) 55%, rgba(224,48,48,0) 80%)',
                      }}
                    />
                  )}

                  {/* Defeated / Dead King crimson KO radial spotlight */}
                  {isDefeatedKing && outcomeAnim && (
                    <span
                      key={`ko-glow-${outcomeAnim.key}`}
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none z-[5] anim-checkmate-ko-glow"
                      style={{
                        background:
                          outcomeAnim.kind === 'checkmate'
                            ? 'radial-gradient(circle at center, rgba(220,38,38,0.92) 0%, rgba(153,27,27,0.62) 56%, rgba(127,29,29,0.08) 88%)'
                            : 'radial-gradient(circle at center, rgba(185,28,28,0.72) 0%, rgba(127,29,29,0.4) 55%, rgba(127,29,29,0) 84%)',
                      }}
                    />
                  )}

                  {/* Victorious King subtle golden crown aura */}
                  {isWinnerKing && outcomeAnim && (
                    <span
                      key={`win-glow-${outcomeAnim.key}`}
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none z-[5] anim-victory-king-glow"
                      style={{
                        background:
                          'radial-gradient(circle at center, rgba(245,193,86,0.56) 0%, rgba(217,158,38,0.22) 56%, rgba(217,158,38,0) 84%)',
                      }}
                    />
                  )}

                  {/* Rank coordinate (left edge) */}
                  {showCoordinates && colIdx === 0 && (
                    <span
                      className="absolute top-[3px] left-[4px] text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none font-mono"
                      style={{ color: coordColor }}
                    >
                      {rank}
                    </span>
                  )}

                  {/* File coordinate (bottom edge) */}
                  {showCoordinates && rowIdx === 7 && (
                    <span
                      className="absolute bottom-[3px] right-[4px] text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none font-mono"
                      style={{ color: coordColor }}
                    >
                      {file}
                    </span>
                  )}

                  {/* Legal move dot, capture ring, or Chess960 castling ring */}
                  {showLegalMoves && targetMeta && (
                    <span
                      data-castle-target={targetMeta.isCastle ? 'true' : undefined}
                      className={
                        targetMeta.isCastle && piece
                          ? 'absolute inset-[7%] rounded-full border-[5px] sm:border-[6px] border-[#81B64C]/85 pointer-events-none z-20 anim-dot-pop'
                          : targetMeta.isCapture
                            ? 'absolute inset-[7%] rounded-full border-[5px] sm:border-[6px] border-black/22 pointer-events-none z-10 anim-dot-pop'
                            : 'w-[30%] h-[30%] rounded-full bg-black/22 pointer-events-none z-10 anim-dot-pop'
                      }
                    />
                  )}

                  {/* Landing settle pulse on destination square */}
                  {isLastTo && moveAnim && (
                    <span
                      key={`ripple-${moveAnim.key}`}
                      aria-hidden="true"
                      className={`absolute inset-[14%] rounded-full border-2 pointer-events-none z-[12] anim-landing-ripple ${
                        moveAnim.isCapture
                          ? 'border-[#F59E0B]/85'
                          : moveAnim.isPromotion
                            ? 'border-[#F6C945]/95'
                            : 'border-white/65'
                      }`}
                    />
                  )}

                  {/* Promotion crown burst halo */}
                  {isLastTo && moveAnim?.isPromotion && (
                    <span
                      key={`promo-ring-${moveAnim.key}`}
                      aria-hidden="true"
                      className="absolute inset-[6%] rounded-full border-[3px] border-[#F6C945] shadow-[0_0_16px_rgba(246,201,69,0.65)] pointer-events-none z-[14] anim-promo-ring"
                    />
                  )}

                  {/* Capture VFX: Ghost piece + Shockwave ring + Shatter shards (all CSS-channel controlled) */}
                  {moveAnim?.capturedGhost && moveAnim.capturedGhost.square === sq && (
                    <React.Fragment key={`capture-vfx-${moveAnim.key}`}>
                      <div
                        aria-hidden="true"
                        className="absolute inset-[6%] pointer-events-none z-[11] anim-capture-ghost"
                        style={
                          {
                            '--knock-x': moveAnim.capturedGhost.knockX,
                            '--knock-y': moveAnim.capturedGhost.knockY,
                            '--knock-rot': moveAnim.capturedGhost.knockRot,
                          } as React.CSSProperties
                        }
                      >
                        <ChessPiece
                          type={moveAnim.capturedGhost.piece.type}
                          color={moveAnim.capturedGhost.piece.color}
                          pieceStyle={pieceStyle}
                        />
                      </div>
                      <span
                        aria-hidden="true"
                        className="absolute inset-[12%] rounded-full border-[3px] border-[#F59E0B]/90 pointer-events-none z-[13] anim-capture-ring"
                      />
                      {CAPTURE_SHARDS.map((shard, shardIdx) => (
                        <span
                          key={shardIdx}
                          aria-hidden="true"
                          className="absolute left-1/2 top-1/2 -ml-1 -mt-1 w-2 h-2 rounded-[2px] bg-[#F5C156] shadow-[0_0_6px_rgba(245,158,11,0.75)] pointer-events-none z-[14] anim-capture-shard"
                          style={
                            {
                              '--shard-x': shard.x,
                              '--shard-y': shard.y,
                              '--shard-rot': shard.rot,
                            } as React.CSSProperties
                          }
                        />
                      ))}
                    </React.Fragment>
                  )}

                  {/* Checkmate Shockwave Rings & Radiating Sparks on the Defeated King's square */}
                  {isDefeatedKing && outcomeAnim?.kind === 'checkmate' && (
                    <React.Fragment key={`mate-vfx-${outcomeAnim.key}`}>
                      <span
                        aria-hidden="true"
                        className="absolute inset-[10%] rounded-full border-[3px] border-[#EF4444] shadow-[0_0_16px_rgba(239,68,68,0.85)] pointer-events-none z-[14] anim-checkmate-ring-1"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute inset-[14%] rounded-full border-2 border-[#F6C945]/95 shadow-[0_0_12px_rgba(246,201,69,0.75)] pointer-events-none z-[14] anim-checkmate-ring-2"
                      />
                      {CHECKMATE_SPARKS.map((spark, sparkIdx) => (
                        <span
                          key={sparkIdx}
                          aria-hidden="true"
                          className={`absolute left-1/2 top-1/2 -ml-1 -mt-1 w-2 h-2 rounded-[2px] pointer-events-none z-[16] anim-checkmate-spark ${
                            spark.gold
                              ? 'bg-[#F6C945] shadow-[0_0_8px_rgba(246,201,69,0.85)]'
                              : 'bg-[#F87171] shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                          }`}
                          style={
                            {
                              '--spark-x': spark.x,
                              '--spark-y': spark.y,
                              '--spark-rot': spark.rot,
                            } as React.CSSProperties
                          }
                        />
                      ))}
                    </React.Fragment>
                  )}

                  {/* Chess Piece SVG with upgraded movement styles, castling sync, and Dead King topple */}
                  {piece && draggingFrom !== sq && (() => {
                    const isPrimaryAnimated = Boolean(isLastTo && moveAnim);
                    const isRookAnimated = Boolean(
                      !isPrimaryAnimated && moveAnim?.secondaryRook && moveAnim.secondaryRook.square === sq
                    );
                    const isFallenKingPiece = Boolean(isDefeatedKing && piece.type === 'k' && outcomeAnim);

                    const animClass = isFallenKingPiece
                      ? outcomeAnim?.kind === 'checkmate'
                        ? 'anim-king-topple'
                        : 'anim-king-surrender'
                      : isPrimaryAnimated
                        ? `anim-piece-slide${moveAnim?.isPromotion ? ' anim-promo-glow' : ''}`
                        : isRookAnimated
                          ? 'anim-rook-slide'
                          : '';

                    const animStyle = isFallenKingPiece && outcomeAnim
                      ? ({
                          '--topple-dir': String(outcomeAnim.toppleDirection),
                        } as React.CSSProperties)
                      : isPrimaryAnimated && moveAnim
                        ? ({
                            '--slide-x': moveAnim.primary.slideX,
                            '--slide-y': moveAnim.primary.slideY,
                            '--anim-tilt-sign': String(moveAnim.primary.tiltSign),
                          } as React.CSSProperties)
                        : isRookAnimated && moveAnim?.secondaryRook
                          ? ({
                              '--slide-x': moveAnim.secondaryRook.slideX,
                              '--slide-y': moveAnim.secondaryRook.slideY,
                            } as React.CSSProperties)
                          : undefined;

                    const animKey = isFallenKingPiece && outcomeAnim
                      ? `dead-king-${outcomeAnim.key}`
                      : isPrimaryAnimated && moveAnim
                        ? moveAnim.key
                        : isRookAnimated && moveAnim
                          ? `rook-${moveAnim.key}`
                          : `${sq}-${piece.color}-${piece.type}`;

                    return (
                      <div
                        key={animKey}
                        className={`w-[88%] h-[88%] relative ${
                          isPrimaryAnimated || isFallenKingPiece ? 'z-[15]' : 'z-10'
                        } pointer-events-none ${animClass}`}
                        style={animStyle}
                      >
                        <ChessPiece type={piece.type} color={piece.color} pieceStyle={pieceStyle} />
                      </div>
                    );
                  })()}

                  {/* Defeated King '#' / Surrender Marker Badge */}
                  {isDefeatedKing && outcomeAnim && (
                    <span
                      key={`dead-badge-${outcomeAnim.key}`}
                      data-testid="dead-king-badge"
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 z-[22] w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#DC2626] text-white border-[1.5px] border-white/90 shadow-[0_2px_8px_rgba(0,0,0,0.55)] flex items-center justify-center text-[11px] sm:text-xs font-black leading-none pointer-events-none anim-dead-king-badge"
                    >
                      {outcomeAnim.kind === 'checkmate' ? '#' : '×'}
                    </span>
                  )}

                  {/* Victorious King Golden Crown Badge */}
                  {isWinnerKing && outcomeAnim && (
                    <span
                      key={`win-badge-${outcomeAnim.key}`}
                      data-testid="winner-king-badge"
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 z-[22] w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#D99E26] text-[#1A1612] border-[1.5px] border-[#FFF3C4] shadow-[0_2px_8px_rgba(0,0,0,0.48)] flex items-center justify-center pointer-events-none anim-dead-king-badge"
                    >
                      <svg viewBox="0 0 16 16" className="w-3 h-3 sm:w-3.5 sm:h-3.5" fill="currentColor">
                        <path d="M2 12.2h12v1.6H2v-1.6zm.4-1.4L1.4 5.2l3.4 2.4L8 3.2l3.2 4.4 3.4-2.4-1 5.6H2.4z" />
                      </svg>
                    </span>
                  )}

                  {/* Chess.com-style move evaluation badge on destination square */}
                  {moveClassification && (
                    <MoveBadge
                      key={`badge-${sq}-${moveClassification}-${fenPlacement}`}
                      classification={moveClassification}
                      variant="board"
                      className="absolute -top-0.5 -right-0.5 z-20 pointer-events-none anim-badge-pop"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* SVG Move Path Trail Overlay (tapered luminous motion streak behind gliding piece) */}
        {moveAnim && moveAnim.trail.length > 0 && (
          <svg
            key={`trail-${moveAnim.key}`}
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-[12] anim-move-trail"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id={`move-trail-grad-${moveAnim.key.replace(/[^a-zA-Z0-9_-]/g, '')}`}
                gradientUnits="userSpaceOnUse"
                x1={moveAnim.trail.x1}
                y1={moveAnim.trail.y1}
                x2={moveAnim.trail.x2}
                y2={moveAnim.trail.y2}
              >
                <stop
                  offset="0%"
                  stopColor={moveAnim.isCapture ? '#F59E0B' : '#FFFFFF'}
                  stopOpacity="0.06"
                />
                <stop
                  offset="55%"
                  stopColor={moveAnim.isCapture ? '#F59E0B' : '#F8FAFC'}
                  stopOpacity="0.34"
                />
                <stop
                  offset="100%"
                  stopColor={moveAnim.isCapture ? '#FBBF24' : '#FFFFFF'}
                  stopOpacity="0.72"
                />
              </linearGradient>
            </defs>
            <circle
              cx={moveAnim.trail.x1}
              cy={moveAnim.trail.y1}
              r="18"
              fill={moveAnim.isCapture ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255, 255, 255, 0.22)'}
            />
            <line
              x1={moveAnim.trail.x1}
              y1={moveAnim.trail.y1}
              x2={moveAnim.trail.x2}
              y2={moveAnim.trail.y2}
              stroke={`url(#move-trail-grad-${moveAnim.key.replace(/[^a-zA-Z0-9_-]/g, '')})`}
              strokeWidth={moveAnim.isCapture ? '24' : '18'}
              strokeLinecap="round"
            />
          </svg>
        )}

        {/* SVG Arrow Overlay (Stockfish Best Move + Threat + User Right-Click Arrows) */}
        {allArrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-20"
            aria-hidden="true"
          >
            {allArrows.map((arrow, idx) => {
              const start = squareToBoardCoords(arrow.from, orientation);
              const end = squareToBoardCoords(arrow.to, orientation);
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const len = Math.hypot(dx, dy);
              if (len < 1) return null;

              const ux = dx / len;
              const uy = dy / len;
              // Shorten shaft slightly so arrowhead lands cleanly at target center
              const headLen = 30;
              const headWidth = 22;
              const shaftStartOffset = 18;
              const sx = start.x + ux * shaftStartOffset;
              const sy = start.y + uy * shaftStartOffset;
              const ex = end.x - ux * headLen;
              const ey = end.y - uy * headLen;

              // Perpendicular unit vector
              const px = -uy;
              const py = ux;

              const tipX = end.x;
              const tipY = end.y;
              const leftX = ex + px * headWidth;
              const leftY = ey + py * headWidth;
              const rightX = ex - px * headWidth;
              const rightY = ey - py * headWidth;

              return (
                <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity={0.9}>
                  <line
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    stroke={arrow.color}
                    strokeWidth="15"
                    strokeLinecap="round"
                  />
                  <polygon points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`} fill={arrow.color} />
                </g>
              );
            })}
          </svg>
        )}

        {/* Dragged Piece Ghost (GPU-composited direct transform for 0 React re-renders during drag) */}
        {draggedPiece && (
          <div
            ref={dragGhostRef}
            className="absolute top-0 left-0 pointer-events-none z-30 w-[13%] h-[13%] will-change-transform"
            style={{
              transform: `translate3d(${dragCoordsRef.current.x}px, ${dragCoordsRef.current.y}px, 0) translate(-50%, -50%)`,
            }}
          >
            <ChessPiece type={draggedPiece.type} color={draggedPiece.color} pieceStyle={pieceStyle} />
          </div>
        )}

        {/* Sleek On-Board Checkmate Callout Ribbon (brief dramatic sweep, pointer-events-none) */}
        {outcomeAnim?.kind === 'checkmate' && (
          <div
            key={`mate-banner-${outcomeAnim.key}`}
            data-testid="checkmate-banner"
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 z-[28] flex justify-center pointer-events-none px-4"
          >
            <div className="anim-checkmate-banner px-6 sm:px-8 py-2.5 sm:py-3 rounded-lg bg-[#141311]/90 border-y border-[#F6C945]/70 shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-sm flex items-center gap-3">
              <span className="w-2.5 h-2.5 rotate-45 bg-[#EF4444] shadow-[0_0_10px_rgba(239,68,68,0.85)] shrink-0" />
              <span className="text-base sm:text-xl font-black tracking-[0.2em] uppercase text-[#FFF8E7]">
                {t('checkmateBanner')}
              </span>
              <span className="w-2.5 h-2.5 rotate-45 bg-[#F6C945] shadow-[0_0_10px_rgba(246,201,69,0.85)] shrink-0" />
            </div>
          </div>
        )}

        {/* Pawn Promotion Dialog */}
        {pendingPromotion && (
          <div className="absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-4 anim-backdrop-enter">
            <div
              role="dialog"
              aria-label={t('promotePawn')}
              className="bg-[var(--app-surface)] border border-[var(--app-border-strong)] rounded-xl p-4 shadow-2xl flex flex-col items-center gap-3 anim-modal-enter"
            >
              <span className="text-sm font-semibold text-[var(--app-text)]">{t('promotePawn')}</span>
              <div className="flex items-center gap-2">
                {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    aria-label={`${t('promotePawn')} ${PIECE_NAMES[promo]}`}
                    onClick={() => {
                      onMove(pendingPromotion.from, pendingPromotion.to, promo);
                      setPendingPromotion(null);
                    }}
                    className="w-14 h-14 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-accent-soft)] border border-[var(--app-border)] hover:border-[var(--app-accent)] p-1.5 anim-interactive cursor-pointer"
                  >
                    <ChessPiece type={promo} color={pendingPromotion.color} pieceStyle={pieceStyle} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromotion(null)}
                className="text-xs text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer"
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

ChessBoard.displayName = 'ChessBoard';
