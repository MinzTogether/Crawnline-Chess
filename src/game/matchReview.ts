import { Chess } from 'chess.js';
import type { EvalScore, MoveRecord } from '../types/chess';
import type { EvaluateOnceResult } from '../engine/stockfishService';
import { positionKeyFromFen } from '../engine/evalStabilizer';
import { classifyMove } from '../engine/uciParser';
import {
  hasLegalChess960Castling,
  parseShredderFen,
  type Chess960CastlingRights,
} from './chess960';
import { isTacticalPieceSacrifice, stripCastlingRights } from './chessLogic';
import { detectOpening } from './openings';

export type SinglePositionEvaluation = EvaluateOnceResult;

export interface MatchReviewPassParams {
  initialFen: string;
  /** Optional Shredder-FEN for Chess960 initial position evaluation */
  initialEngineFen?: string;
  /** Optional Chess960 castling rights for initialFen (prevents false stalemate detection) */
  initialChess960Rights?: Chess960CastlingRights | null;
  /** Optional callback to determine whether a Chess960 position still has any legal move */
  hasLegalChess960Move?: (
    fen: string,
    rights: Chess960CastlingRights | null,
    engineFen?: string
  ) => boolean;
  moves: MoveRecord[];
  isStandardVariant: boolean;
  depth?: number;
  evaluatePosition: (
    fen: string,
    depth: number,
    engineFen?: string
  ) => Promise<SinglePositionEvaluation>;
  isCancelled: () => boolean;
  onMoveReviewed?: (payload: {
    reviewedMoves: MoveRecord[];
    progressPct: number;
    fen: string;
    engineFen: string;
    score: EvalScore;
    depth: number;
  }) => void;
}

export interface MatchReviewPassResult {
  completed: boolean;
  cancelled: boolean;
  error: string | null;
  reviewedMoves: MoveRecord[];
}

function repetitionKeyFromFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length >= 4) {
    return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]}`;
  }
  return fen.trim();
}

function resolveChess960Rights(
  explicitRights: Chess960CastlingRights | null | undefined,
  engineFen: string | undefined,
  isStandardVariant: boolean
): Chess960CastlingRights | null {
  if (explicitRights) return explicitRights;
  if (isStandardVariant || !engineFen) return null;
  const castlingField = engineFen.trim().split(/\s+/)[2];
  if (!castlingField || castlingField === '-') return null;
  const parsed = parseShredderFen(engineFen);
  return parsed.ok ? parsed.castlingRights : null;
}

function getTerminalScoreIfGameOver(
  fen: string,
  options?: {
    historyChess?: Chess | null;
    isThreefoldRepetition?: boolean;
    chess960Rights?: Chess960CastlingRights | null;
    engineFen?: string;
    hasLegalChess960Move?: (
      fen: string,
      rights: Chess960CastlingRights | null,
      engineFen?: string
    ) => boolean;
  }
): { score: EvalScore; bestMove: null } | null {
  try {
    // Use the maintained history Chess instance directly when its 5-field state matches fen;
    // otherwise inspect fen directly while preserving history-derived threefold repetition.
    const useHistoryInstance = Boolean(
      options?.historyChess &&
        positionKeyFromFen(options.historyChess.fen()) === positionKeyFromFen(fen)
    );
    const chess = useHistoryInstance ? options!.historyChess! : new Chess(fen);

    if (chess.isCheckmate()) {
      return {
        score: { type: 'mate', value: chess.turn() === 'w' ? -1 : 1 },
        bestMove: null,
      };
    }

    const isThreefold =
      Boolean(options?.isThreefoldRepetition) ||
      (options?.historyChess ? options.historyChess.isThreefoldRepetition() : false) ||
      chess.isThreefoldRepetition();

    if (isThreefold) {
      return {
        score: { type: 'cp', value: 0 },
        bestMove: null,
      };
    }

    if (!chess.isGameOver()) return null;

    if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) {
      return {
        score: { type: 'cp', value: 0 },
        bestMove: null,
      };
    }
    if (chess.isStalemate()) {
      const rights = options?.chess960Rights ?? null;
      const hasChess960Move = options?.hasLegalChess960Move
        ? options.hasLegalChess960Move(fen, rights, options.engineFen)
        : hasLegalChess960Castling(fen, rights);
      if (hasChess960Move) {
        return null;
      }
    }
    return {
      score: { type: 'cp', value: 0 },
      bestMove: null,
    };
  } catch {
    if (options?.isThreefoldRepetition) {
      return {
        score: { type: 'cp', value: 0 },
        bestMove: null,
      };
    }
    return null;
  }
}

/**
 * Runs a full Stockfish game review across a move list with cooperative cancellation checks
 * before and after every asynchronous evaluation call. Maintains full Chess move history so
 * threefold repetition draws are detected before consulting the cache or calling Stockfish,
 * and never records fake evaluations when the engine fails, times out, or is cancelled.
 */
export async function executeMatchReviewPass({
  initialFen,
  initialEngineFen,
  initialChess960Rights,
  hasLegalChess960Move,
  moves,
  isStandardVariant,
  depth = 10,
  evaluatePosition,
  isCancelled,
  onMoveReviewed,
}: MatchReviewPassParams): Promise<MatchReviewPassResult> {
  if (moves.length === 0) {
    return { completed: true, cancelled: false, error: null, reviewedMoves: [] };
  }

  const reviewed: MoveRecord[] = [...moves];
  if (isCancelled()) {
    return { completed: false, cancelled: true, error: null, reviewedMoves: reviewed };
  }

  // Per-pass cache deduplicates identical positions (including halfmove clock) within this pass
  // without ever reusing stale evaluations across separate passes.
  const passEvalCache = new Map<string, { score: EvalScore; bestMove: string | null }>();

  // Maintain full Chess move history across the review pass for native repetition detection,
  // plus a 4-field Shredder-FEN repetition counter so Chess960 castling games also track repeats.
  let historyChess: Chess | null = null;
  let historySynced = false;
  try {
    const startFenForHistory = isStandardVariant
      ? initialFen
      : stripCastlingRights(initialFen, 'both');
    historyChess = new Chess(startFenForHistory);
    historySynced = true;
  } catch {
    historyChess = null;
    historySynced = false;
  }

  const initialEvalFen = initialEngineFen ?? initialFen;
  const repetitionCounts = new Map<string, number>();
  repetitionCounts.set(repetitionKeyFromFen(initialEvalFen), 1);

  let prevEval: { score: EvalScore; bestMove: string | null };
  const initialRights = resolveChess960Rights(
    initialChess960Rights,
    initialEngineFen,
    isStandardVariant
  );
  const initialTerminal = getTerminalScoreIfGameOver(initialFen, {
    historyChess: historySynced ? historyChess : null,
    isThreefoldRepetition: false,
    chess960Rights: initialRights,
    engineFen: initialEvalFen,
    hasLegalChess960Move,
  });
  if (initialTerminal) {
    prevEval = initialTerminal;
  } else {
    let initialRes: SinglePositionEvaluation;
    try {
      initialRes = await evaluatePosition(initialFen, depth, initialEvalFen);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Engine evaluation failed';
      return {
        completed: false,
        cancelled: isCancelled(),
        error: isCancelled() ? null : msg,
        reviewedMoves: reviewed,
      };
    }

    if (isCancelled() || initialRes.status === 'cancelled') {
      return { completed: false, cancelled: true, error: null, reviewedMoves: reviewed };
    }
    if (initialRes.status !== 'completed') {
      return {
        completed: false,
        cancelled: false,
        error: initialRes.error,
        reviewedMoves: reviewed,
      };
    }
    prevEval = { score: initialRes.score, bestMove: initialRes.bestMove };
    passEvalCache.set(positionKeyFromFen(initialEvalFen), prevEval);
  }

  for (let i = 0; i < reviewed.length; i++) {
    if (isCancelled()) {
      return { completed: false, cancelled: true, error: null, reviewedMoves: reviewed };
    }

    const move = reviewed[i];
    const moveEngineFen = move.engineFenAfter ?? move.fenAfter;
    const moveRights = resolveChess960Rights(
      move.castlingRights960,
      move.engineFenAfter,
      isStandardVariant
    );

    // Advance maintained Chess history and 4-field repetition counter BEFORE checking cache/engine
    if (historySynced && historyChess) {
      try {
        const replayed = historyChess.move({
          from: move.from,
          to: move.to,
          promotion: move.promotion,
        });
        if (!replayed) {
          historySynced = false;
        }
      } catch {
        historySynced = false;
      }
    }

    const repKey = repetitionKeyFromFen(moveEngineFen);
    const repCount = (repetitionCounts.get(repKey) ?? 0) + 1;
    repetitionCounts.set(repKey, repCount);
    const isThreefoldAfter =
      (historySynced && historyChess !== null && historyChess.isThreefoldRepetition()) ||
      repCount >= 3;

    const moveCacheKey = positionKeyFromFen(moveEngineFen);
    let afterEval: { score: EvalScore; bestMove: string | null };
    const terminalAfter = getTerminalScoreIfGameOver(move.fenAfter, {
      historyChess: historySynced ? historyChess : null,
      isThreefoldRepetition: isThreefoldAfter,
      chess960Rights: moveRights,
      engineFen: moveEngineFen,
      hasLegalChess960Move,
    });
    const cachedAfter = terminalAfter ? null : passEvalCache.get(moveCacheKey) ?? null;

    if (terminalAfter) {
      afterEval = terminalAfter;
    } else if (cachedAfter) {
      afterEval = cachedAfter;
    } else {
      let afterRes: SinglePositionEvaluation;
      try {
        afterRes = await evaluatePosition(move.fenAfter, depth, moveEngineFen);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Engine evaluation failed';
        return {
          completed: false,
          cancelled: isCancelled(),
          error: isCancelled() ? null : msg,
          reviewedMoves: reviewed,
        };
      }

      if (isCancelled() || afterRes.status === 'cancelled') {
        return { completed: false, cancelled: true, error: null, reviewedMoves: reviewed };
      }
      if (afterRes.status !== 'completed') {
        return {
          completed: false,
          cancelled: false,
          error: afterRes.error,
          reviewedMoves: reviewed,
        };
      }
      afterEval = { score: afterRes.score, bestMove: afterRes.bestMove };
      passEvalCache.set(moveCacheKey, afterEval);
    }

    const isBook =
      isStandardVariant &&
      i < 6 &&
      Boolean(detectOpening(reviewed.slice(0, i + 1).map((x) => x.san)));

    const classified = classifyMove({
      evalBefore: prevEval.score,
      evalAfter: afterEval.score,
      mover: move.color,
      playedUci: move.uci,
      bestUci: prevEval.bestMove,
      isBook,
      isSacrifice: isTacticalPieceSacrifice(move),
    });

    reviewed[i] = {
      ...move,
      bestMoveBefore: prevEval.bestMove ?? move.bestMoveBefore,
      evalAfter: afterEval.score,
      classification: classified.classification,
      accuracy: classified.accuracy,
    };

    prevEval = afterEval;
    const progressPct = Math.round(((i + 1) / reviewed.length) * 100);
    onMoveReviewed?.({
      reviewedMoves: [...reviewed],
      progressPct,
      fen: move.fenAfter,
      engineFen: moveEngineFen,
      score: afterEval.score,
      depth,
    });
  }

  return {
    completed: !isCancelled(),
    cancelled: isCancelled(),
    error: null,
    reviewedMoves: reviewed,
  };
}
