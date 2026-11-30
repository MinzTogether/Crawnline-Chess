import test from 'node:test';
import assert from 'node:assert/strict';
import { STOCKFISH_LEVELS } from '../types/chess';
import type { OpponentMoveResult } from '../engine/stockfishService';
import { executeBotTurn } from './botTurnController';

const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const LEVEL = STOCKFISH_LEVELS[2];

test('executeBotTurn exits cleanly on cancelled without retrying or reporting an error', async () => {
  let calls = 0;
  let resets = 0;
  let retryNotifications = 0;
  let appliedCalls = 0;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async (): Promise<OpponentMoveResult> => {
      calls += 1;
      return { status: 'cancelled', reason: 'cancelled' };
    },
    resetOpponent: () => {
      resets += 1;
    },
    applyUciMove: () => {
      appliedCalls += 1;
      return true;
    },
    isCancelled: () => false,
    onRetryStateChange: () => {
      retryNotifications += 1;
    },
    maxAutoRetries: 2,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.deepEqual(outcome, { status: 'cancelled', reason: 'cancelled' });
  assert.equal(calls, 1);
  assert.equal(resets, 0);
  assert.equal(retryNotifications, 0);
  assert.equal(appliedCalls, 0);
});

test('executeBotTurn retries with worker reset on no_move (bestmove none) and recovers when retry succeeds', async () => {
  let calls = 0;
  let resets = 0;
  const retryAttempts: number[] = [];
  const appliedMoves: string[] = [];

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async (): Promise<OpponentMoveResult> => {
      calls += 1;
      if (calls === 1) {
        return { status: 'no_move', reason: 'bestmove (none)' };
      }
      return { status: 'move', move: 'e7e5' };
    },
    resetOpponent: () => {
      resets += 1;
    },
    applyUciMove: (from, to, promo) => {
      appliedMoves.push(`${from}${to}${promo ?? ''}`);
      return true;
    },
    isCancelled: () => false,
    onRetryStateChange: (attempt) => retryAttempts.push(attempt),
    maxAutoRetries: 2,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.deepEqual(outcome, { status: 'applied', move: 'e7e5', attempts: 2 });
  assert.equal(calls, 2);
  assert.equal(resets, 1);
  assert.deepEqual(retryAttempts, [2]);
  assert.deepEqual(appliedMoves, ['e7e5']);
});

test('executeBotTurn bounds retries on persistent no_move and surfaces recoverable no_move failure', async () => {
  let calls = 0;
  let resets = 0;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async (): Promise<OpponentMoveResult> => {
      calls += 1;
      return { status: 'no_move', reason: 'Stockfish returned no legal move' };
    },
    resetOpponent: () => {
      resets += 1;
    },
    applyUciMove: () => true,
    isCancelled: () => false,
    maxAutoRetries: 2,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.equal(outcome.status, 'failed');
  if (outcome.status === 'failed') {
    assert.equal(outcome.error.kind, 'no_move');
    assert.equal(outcome.error.attempts, 3);
  }
  assert.equal(calls, 3);
  assert.equal(resets, 2);
});

test('executeBotTurn retries on runtime error or timeout and recovers cleanly when worker reboots', async () => {
  let calls = 0;
  let resets = 0;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async (): Promise<OpponentMoveResult> => {
      calls += 1;
      if (calls === 1) {
        return { status: 'error', kind: 'timeout', error: 'Search timed out' };
      }
      if (calls === 2) {
        throw new Error('WASM memory fault');
      }
      return { status: 'move', move: 'c7c5' };
    },
    resetOpponent: () => {
      resets += 1;
    },
    applyUciMove: () => true,
    isCancelled: () => false,
    maxAutoRetries: 2,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.deepEqual(outcome, { status: 'applied', move: 'c7c5', attempts: 3 });
  assert.equal(calls, 3);
  assert.equal(resets, 2);
});

test('executeBotTurn surfaces typed timeout/runtime error after exhausting bounded retries', async () => {
  let calls = 0;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async (): Promise<OpponentMoveResult> => {
      calls += 1;
      return { status: 'error', kind: 'timeout', error: 'Stockfish opponent timed out' };
    },
    applyUciMove: () => true,
    isCancelled: () => false,
    maxAutoRetries: 2,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.equal(outcome.status, 'failed');
  if (outcome.status === 'failed') {
    assert.equal(outcome.error.kind, 'timeout');
    assert.equal(outcome.error.attempts, 3);
    assert.match(outcome.error.message, /timed out/i);
  }
  assert.equal(calls, 3);
});

test('executeBotTurn retries if Stockfish returns an illegal or malformed move and fails cleanly if persistent', async () => {
  let calls = 0;
  let resets = 0;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async (): Promise<OpponentMoveResult> => {
      calls += 1;
      if (calls === 1) return { status: 'move', move: 'bad' };
      return { status: 'move', move: 'e8e1' };
    },
    resetOpponent: () => {
      resets += 1;
    },
    applyUciMove: () => false,
    isCancelled: () => false,
    maxAutoRetries: 1,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.equal(outcome.status, 'failed');
  if (outcome.status === 'failed') {
    assert.equal(outcome.error.kind, 'illegal_move');
    assert.equal(outcome.error.attempts, 2);
  }
  assert.equal(calls, 2);
  assert.equal(resets, 1);
});

test('executeBotTurn aborts immediately if cancelled while waiting for minMoveDelayMs before applying', async () => {
  let cancelled = false;
  let applied = false;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async () => ({ status: 'move', move: 'e7e5' }),
    applyUciMove: () => {
      applied = true;
      return true;
    },
    isCancelled: () => cancelled,
    minMoveDelayMs: 100,
    now: () => 0,
    sleep: async () => {
      cancelled = true;
    },
  });

  assert.deepEqual(outcome, { status: 'cancelled', reason: 'cancelled' });
  assert.equal(applied, false);
});

test('executeBotTurn catches synchronous throws from applyUciMove, retries, and recovers cleanly', async () => {
  let calls = 0;
  let resets = 0;

  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async () => {
      calls += 1;
      return { status: 'move', move: 'e7e5' };
    },
    resetOpponent: () => {
      resets += 1;
    },
    applyUciMove: () => {
      if (calls === 1) {
        throw new Error('Board sync fault');
      }
      return true;
    },
    isCancelled: () => false,
    maxAutoRetries: 1,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.deepEqual(outcome, { status: 'applied', move: 'e7e5', attempts: 2 });
  assert.equal(calls, 2);
  assert.equal(resets, 1);
});

test('executeBotTurn returns runtime failure instead of rejecting if applyUciMove always throws', async () => {
  const outcome = await executeBotTurn({
    fen: AFTER_E4_FEN,
    level: LEVEL,
    chess960: false,
    computeMove: async () => ({ status: 'move', move: 'e7e5' }),
    applyUciMove: () => {
      throw new Error('Persistent board error');
    },
    isCancelled: () => false,
    maxAutoRetries: 1,
    retryDelayMs: 0,
    minMoveDelayMs: 0,
  });

  assert.equal(outcome.status, 'failed');
  if (outcome.status === 'failed') {
    assert.equal(outcome.error.kind, 'runtime');
    assert.equal(outcome.error.attempts, 2);
    assert.match(outcome.error.message, /Persistent board error/);
  }
});
