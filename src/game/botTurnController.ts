import type { PieceSymbol, Square } from 'chess.js';
import type { OpponentMoveResult } from '../engine/stockfishService';
import type { StockfishLevel } from '../types/chess';

export type BotTurnFailureKind = 'timeout' | 'runtime' | 'no_move' | 'illegal_move';

export interface BotTurnError {
  kind: BotTurnFailureKind;
  message: string;
  attempts: number;
}

export type BotTurnOutcome =
  | { status: 'applied'; move: string; attempts: number }
  | { status: 'cancelled'; reason: string }
  | { status: 'failed'; error: BotTurnError };

export interface ExecuteBotTurnParams {
  fen: string;
  level: StockfishLevel;
  chess960: boolean;
  computeMove: (fen: string, level: StockfishLevel, chess960: boolean) => Promise<OpponentMoveResult>;
  resetOpponent?: () => void;
  applyUciMove: (from: Square, to: Square, promotion?: PieceSymbol) => boolean;
  isCancelled: () => boolean;
  onRetryStateChange?: (attempt: number, maxAttempts: number) => void;
  maxAutoRetries?: number;
  retryDelayMs?: number;
  minMoveDelayMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const UCI_MOVE_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Orchestrates a Stockfish bot turn with distinct handling for:
 * 1. Intentional cancellations (`cancelled` / superseded / terminated) — exits immediately with no retry or error.
 * 2. Empty / null engine replies (`no_move`, e.g. `bestmove (none)`) — resets worker and retries up to `maxAutoRetries`.
 * 3. Runtime / timeout errors or illegal UCI replies — resets worker and retries up to `maxAutoRetries`.
 *
 * When bounded retries are exhausted, surfaces a typed `BotTurnError` so the UI can let the player
 * recover the match (Retry / Takeback / New Match) instead of stalling permanently on the bot's turn.
 */
export async function executeBotTurn({
  fen,
  level,
  chess960,
  computeMove,
  resetOpponent,
  applyUciMove,
  isCancelled,
  onRetryStateChange,
  maxAutoRetries = 2,
  retryDelayMs = 250,
  minMoveDelayMs = 340,
  now = defaultNow,
  sleep = defaultSleep,
}: ExecuteBotTurnParams): Promise<BotTurnOutcome> {
  const maxAttempts = Math.max(1, 1 + Math.max(0, Math.floor(maxAutoRetries)));
  let lastError: BotTurnError = {
    kind: 'runtime',
    message: 'Stockfish bot could not complete its move.',
    attempts: 0,
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (isCancelled()) {
      return { status: 'cancelled', reason: 'cancelled' };
    }

    if (attempt > 1) {
      onRetryStateChange?.(attempt, maxAttempts);
      try {
        resetOpponent?.();
      } catch {
        // Ignore worker termination faults during recovery reset
      }
      if (retryDelayMs > 0) {
        await sleep(retryDelayMs);
      }
      if (isCancelled()) {
        return { status: 'cancelled', reason: 'cancelled' };
      }
    }

    const startedAt = now();
    let result: OpponentMoveResult;
    try {
      result = await computeMove(fen, level, chess960);
    } catch (err) {
      if (isCancelled()) {
        return { status: 'cancelled', reason: 'cancelled' };
      }
      result = {
        status: 'error',
        kind: 'runtime',
        error: err instanceof Error ? err.message : 'Stockfish opponent runtime error',
      };
    }

    if (isCancelled()) {
      return { status: 'cancelled', reason: 'cancelled' };
    }

    if (result.status === 'cancelled') {
      return { status: 'cancelled', reason: result.reason };
    }

    if (result.status === 'no_move') {
      lastError = {
        kind: 'no_move',
        message: result.reason || 'Stockfish returned no move for this position.',
        attempts: attempt,
      };
      continue;
    }

    if (result.status === 'error') {
      lastError = {
        kind: result.kind,
        message: result.error || 'Stockfish encountered a runtime error.',
        attempts: attempt,
      };
      continue;
    }

    const uciMove = result.move.trim().toLowerCase();
    if (!UCI_MOVE_PATTERN.test(uciMove)) {
      lastError = {
        kind: 'illegal_move',
        message: `Stockfish returned a malformed move (${result.move}).`,
        attempts: attempt,
      };
      continue;
    }

    const elapsed = now() - startedAt;
    const remainingDelay = Math.max(0, minMoveDelayMs - elapsed);
    if (remainingDelay > 0) {
      await sleep(remainingDelay);
      if (isCancelled()) {
        return { status: 'cancelled', reason: 'cancelled' };
      }
    }

    const from = uciMove.slice(0, 2) as Square;
    const to = uciMove.slice(2, 4) as Square;
    const promotion = uciMove.length === 5 ? (uciMove[4] as PieceSymbol) : undefined;
    const applied = applyUciMove(from, to, promotion);
    if (applied) {
      return { status: 'applied', move: uciMove, attempts: attempt };
    }

    if (isCancelled()) {
      return { status: 'cancelled', reason: 'cancelled' };
    }

    lastError = {
      kind: 'illegal_move',
      message: `Stockfish returned an illegal move (${uciMove}) for the current board.`,
      attempts: attempt,
    };
  }

  return {
    status: 'failed',
    error: lastError,
  };
}
