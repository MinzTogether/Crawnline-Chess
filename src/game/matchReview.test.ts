import test from 'node:test';
import assert from 'node:assert/strict';
import type { Square } from 'chess.js';
import { applyRuleMove } from './chessLogic';
import { executeMatchReviewPass, type SinglePositionEvaluation } from './matchReview';
import {
  StockfishAnalyzer,
  type BootableWorkerLike,
  type StockfishWorkerFactory,
} from '../engine/stockfishService';
import type { MoveRecord } from '../types/chess';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function buildSampleMoves(pairs: Array<[Square, Square]>): MoveRecord[] {
  const moves: MoveRecord[] = [];
  for (const [from, to] of pairs) {
    const res = applyRuleMove({
      initialFen: START_FEN,
      moves,
      from,
      to,
      allowCastling: true,
    });
    assert.ok(res);
    moves.push({
      ply: moves.length + 1,
      moveNumber: res.moveNumber,
      color: res.color,
      san: res.san,
      uci: res.uci,
      from: res.from,
      to: res.to,
      piece: res.piece,
      captured: res.captured,
      promotion: res.promotion,
      fenBefore: res.fenBefore,
      fenAfter: res.fenAfter,
    });
  }
  return moves;
}

const okEval = (cp: number, bestMove: string | null = 'e2e4'): SinglePositionEvaluation => ({
  status: 'completed',
  score: { type: 'cp', value: cp },
  bestMove,
});

test('executeMatchReviewPass completes full review and reports progress up to 100%', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
  ]);

  const progressUpdates: number[] = [];
  const result = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: async () => okEval(25),
    isCancelled: () => false,
    onMoveReviewed: ({ progressPct }) => {
      progressUpdates.push(progressPct);
    },
  });

  assert.equal(result.completed, true);
  assert.equal(result.cancelled, false);
  assert.equal(result.error, null);
  assert.deepEqual(progressUpdates, [33, 67, 100]);
  assert.equal(result.reviewedMoves.length, 3);
  for (const m of result.reviewedMoves) {
    assert.ok(m.classification);
    assert.equal(typeof m.accuracy, 'number');
  }
});

test('executeMatchReviewPass evaluates terminal checkmate move directly without fake 0cp score', async () => {
  // Fool's Mate: 1. f3 e5 2. g4 Qh4#
  const foolsMateMoves = buildSampleMoves([
    ['f2', 'f3'],
    ['e7', 'e5'],
    ['g2', 'g4'],
    ['d8', 'h4'],
  ]);

  let evalCalls = 0;
  const result = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: foolsMateMoves,
    isStandardVariant: true,
    evaluatePosition: async () => {
      evalCalls += 1;
      return okEval(-200, 'd8h4');
    },
    isCancelled: () => false,
  });

  assert.equal(result.completed, true);
  // 1 initial + 3 non-terminal moves = 4 Stockfish calls; ply 4 (checkmate) resolved directly
  assert.equal(evalCalls, 4);
  assert.deepEqual(result.reviewedMoves[3].evalAfter, { type: 'mate', value: -1 });
});

test('executeMatchReviewPass aborts cleanly on engine error or timeout without writing fake evaluations', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
  ]);

  let callCount = 0;
  const progressUpdates: number[] = [];

  const result = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: async () => {
      callCount += 1;
      if (callCount <= 2) return okEval(20);
      return {
        status: 'timeout',
        score: null,
        bestMove: null,
        error: 'Stockfish search timed out',
      };
    },
    isCancelled: () => false,
    onMoveReviewed: ({ progressPct }) => {
      progressUpdates.push(progressPct);
    },
  });

  assert.equal(result.completed, false);
  assert.equal(result.cancelled, false);
  assert.match(result.error ?? '', /timed out/i);
  assert.deepEqual(progressUpdates, [33]);
  // Ply 2 and 3 must NOT have fake 0cp evaluations written
  assert.equal(result.reviewedMoves[1].evalAfter, undefined);
  assert.equal(result.reviewedMoves[1].classification, undefined);
  assert.equal(result.reviewedMoves[2].evalAfter, undefined);
});

test('executeMatchReviewPass exits immediately without mutating when cancelled before initial eval resolves', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
  ]);

  let cancelled = false;
  let resolveInitial!: (val: SinglePositionEvaluation) => void;
  let reviewCallbackCount = 0;

  const reviewPromise = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: () =>
      new Promise<SinglePositionEvaluation>((resolve) => {
        resolveInitial = resolve;
      }),
    isCancelled: () => cancelled,
    onMoveReviewed: () => {
      reviewCallbackCount += 1;
    },
  });

  cancelled = true;
  resolveInitial(okEval(20));

  const result = await reviewPromise;
  assert.equal(result.completed, false);
  assert.equal(result.cancelled, true);
  assert.equal(reviewCallbackCount, 0);
  assert.equal(result.reviewedMoves[0].classification, undefined);
});

test('executeMatchReviewPass stops cleanly mid-review when cancelled while awaiting a move evaluation', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
  ]);

  let cancelled = false;
  let evalCalls = 0;
  let releasePly2!: (val: SinglePositionEvaluation) => void;
  const reportedProgress: number[] = [];

  const reviewPromise = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: () => {
      evalCalls += 1;
      if (evalCalls <= 2) {
        return Promise.resolve(okEval(20));
      }
      return new Promise<SinglePositionEvaluation>((resolve) => {
        releasePly2 = resolve;
      });
    },
    isCancelled: () => cancelled,
    onMoveReviewed: ({ progressPct }) => {
      reportedProgress.push(progressPct);
    },
  });

  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(reportedProgress, [33]);
  assert.equal(evalCalls, 3);

  cancelled = true;
  releasePly2(okEval(15, 'g1f3'));

  const result = await reviewPromise;
  assert.equal(result.completed, false);
  assert.equal(result.cancelled, true);
  assert.deepEqual(reportedProgress, [33]);
  assert.equal(evalCalls, 3);
  assert.ok(result.reviewedMoves[0].classification);
  assert.equal(result.reviewedMoves[1].classification, undefined);
  assert.equal(result.reviewedMoves[2].classification, undefined);
});

test('cancelling review via StockfishAnalyzer.stop() unblocks pending evaluateOnce and halts review cleanly', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
  ]);

  let emitWorkerMessage: (data: string) => void = () => {};
  const worker: BootableWorkerLike = {
    postMessage() {},
    terminate() {},
    addEventListener() {},
    removeEventListener() {},
  };
  const factory: StockfishWorkerFactory = async (callbacks) => {
    emitWorkerMessage = (data: string) => callbacks.onMessage({ data } as MessageEvent);
    return { worker, backend: 'wasm', disposeListeners: () => {} };
  };

  const analyzer = new StockfishAnalyzer(factory);
  let activeRunId = 1;
  const runId = activeRunId;
  let updates = 0;

  const reviewPromise = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => activeRunId !== runId,
    onMoveReviewed: () => {
      updates += 1;
    },
  });

  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  emitWorkerMessage('readyok');

  activeRunId += 1;
  analyzer.stop();

  const result = await reviewPromise;
  assert.equal(result.completed, false);
  assert.equal(result.cancelled, true);
  assert.equal(result.error, null);
  assert.equal(updates, 0);

  analyzer.terminate();
});

test('overlapping review runs prevent stale run #1 from writing after run #2 supersedes it', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
  ]);

  let currentRunId = 0;
  let resolveRun1Eval!: (val: SinglePositionEvaluation) => void;
  const writes: string[] = [];

  const run1Id = ++currentRunId;
  const run1Promise = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: () =>
      new Promise<SinglePositionEvaluation>((resolve) => {
        resolveRun1Eval = resolve;
      }),
    isCancelled: () => currentRunId !== run1Id,
    onMoveReviewed: () => {
      writes.push('run1');
    },
  });

  const run2Id = ++currentRunId;
  const run2Promise = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    evaluatePosition: async () => okEval(30),
    isCancelled: () => currentRunId !== run2Id,
    onMoveReviewed: () => {
      writes.push('run2');
    },
  });

  resolveRun1Eval(okEval(-999, 'a2a3'));

  const [res1, res2] = await Promise.all([run1Promise, run2Promise]);
  assert.equal(res1.completed, false);
  assert.equal(res2.completed, true);
  assert.deepEqual(writes, ['run2', 'run2']);
});

// ---------- End-to-End Game Review <-> StockfishAnalyzer Job Queue Scenarios ----------

function createAutoRespondingAnalyzerHarness(options?: {
  crashOnGoNumber?: number;
  evalDelayMs?: number;
}) {
  let bootCount = 0;
  let goCount = 0;
  const terminatedWorkers: number[] = [];

  const factory: StockfishWorkerFactory = async (callbacks) => {
    bootCount += 1;
    const workerId = bootCount;
    let alive = true;
    let currentDepth = 10;
    let pendingTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (pendingTimer !== null) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
    };

    const worker: BootableWorkerLike = {
      postMessage(cmd: string) {
        if (!alive) return;
        if (cmd === 'isready') {
          setTimeout(() => {
            if (alive) callbacks.onMessage({ data: 'readyok' } as MessageEvent);
          }, 0);
        } else if (cmd.startsWith('go depth ')) {
          goCount += 1;
          const thisGo = goCount;
          currentDepth = Number(cmd.replace('go depth ', '')) || 10;
          clearTimer();
          pendingTimer = setTimeout(() => {
            pendingTimer = null;
            if (!alive) return;
            if (options?.crashOnGoNumber && thisGo === options.crashOnGoNumber) {
              callbacks.onError(new Error('WASM runtime trap during review'));
              return;
            }
            const cp = 20 + thisGo * 5;
            callbacks.onMessage({
              data: `info depth ${currentDepth} seldepth ${currentDepth + 1} multipv 1 score cp ${cp} nodes 500 nps 5000 pv e2e4`,
            } as MessageEvent);
            callbacks.onMessage({ data: 'bestmove e2e4' } as MessageEvent);
          }, options?.evalDelayMs ?? 8);
        } else if (cmd === 'stop') {
          clearTimer();
          setTimeout(() => {
            if (alive) callbacks.onMessage({ data: 'bestmove e2e4' } as MessageEvent);
          }, 0);
        }
      },
      terminate() {
        alive = false;
        clearTimer();
        terminatedWorkers.push(workerId);
      },
      addEventListener() {},
      removeEventListener() {},
    };

    return {
      worker,
      backend: 'wasm',
      disposeListeners: () => {
        alive = false;
        clearTimer();
      },
    };
  };

  return {
    factory,
    getBootCount: () => bootCount,
    getGoCount: () => goCount,
    terminatedWorkers,
  };
}

test('Scenario 1: Starting Game Review while realtime analysis is running yields clean handoff and resumes realtime afterwards', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
  ]);
  const harness = createAutoRespondingAnalyzerHarness({ evalDelayMs: 12 });
  const analyzer = new StockfishAnalyzer(harness.factory);

  let isReviewing = false;
  const realtimeUpdatesDuringReview: number[] = [];
  const realtimeUpdatesAfterReview: number[] = [];

  // 1. Start realtime analysis
  await analyzer.analyzePosition(
    sampleMoves[2].fenAfter,
    { depth: 16, multiPv: 2 },
    (snap) => {
      if (isReviewing) realtimeUpdatesDuringReview.push(snap.depth);
    }
  );
  await new Promise((r) => setTimeout(r, 4));

  // 2. Start Game Review while realtime analysis is actively searching
  isReviewing = true;
  analyzer.stop();
  const reviewRes = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => false,
  });
  isReviewing = false;

  assert.equal(reviewRes.completed, true);
  assert.equal(reviewRes.error, null);
  assert.equal(realtimeUpdatesDuringReview.length, 0);
  assert.deepEqual(analyzer.getQueueState(), {
    phase: 'idle',
    isRunning: true,
    backend: 'wasm',
    activeJobMode: null,
    queuedJobMode: null,
    pendingSyncCount: 0,
  });

  // 3. Resume realtime analysis after Review finishes
  await analyzer.analyzePosition(
    sampleMoves[2].fenAfter,
    { depth: 14, multiPv: 2 },
    (snap) => {
      realtimeUpdatesAfterReview.push(snap.depth);
    }
  );
  await new Promise((r) => setTimeout(r, 30));

  assert.ok(realtimeUpdatesAfterReview.length >= 1);
  assert.equal(harness.getBootCount(), 1);
  analyzer.terminate();
});

test('Scenario 2 & 3: Exiting Review mid-way and switching screens cancel cleanly with zero hung Promises or lingering jobs', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
    ['b8', 'c6'],
  ]);
  const harness = createAutoRespondingAnalyzerHarness({ evalDelayMs: 25 });
  const analyzer = new StockfishAnalyzer(harness.factory);

  // Mid-review cancel via stop()
  let runId = 1;
  const firstRunId = runId;
  const progressA: number[] = [];
  const reviewA = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => runId !== firstRunId,
    onMoveReviewed: ({ progressPct }) => progressA.push(progressPct),
  });

  await new Promise((r) => setTimeout(r, 35));
  runId += 1;
  analyzer.stop();

  const resA = await reviewA;
  assert.equal(resA.completed, false);
  assert.equal(resA.cancelled, true);
  assert.equal(resA.error, null);
  assert.ok(progressA.length < sampleMoves.length);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(analyzer.getQueueState().activeJobMode, null);
  assert.equal(analyzer.getQueueState().queuedJobMode, null);

  // Switch screen mid-review (terminate + runId bump) -> no leaked worker, next screen works cleanly
  const secondRunId = ++runId;
  const reviewB = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => runId !== secondRunId,
  });

  await new Promise((r) => setTimeout(r, 15));
  runId += 1;
  analyzer.terminate();

  const resB = await reviewB;
  assert.equal(resB.completed, false);
  assert.equal(resB.cancelled, true);
  assert.equal(resB.error, null);
  assert.equal(analyzer.isRunning(), false);
  assert.deepEqual(analyzer.getQueueState(), {
    phase: 'idle',
    isRunning: false,
    backend: null,
    activeJobMode: null,
    queuedJobMode: null,
    pendingSyncCount: 0,
  });
});

test('Scenario 4: Starting Review #2 while Review #1 is running on the same StockfishAnalyzer settles #1 cleanly and finishes #2', async () => {
  const game1Moves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['d2', 'd4'],
  ]);
  const game2Moves = buildSampleMoves([
    ['d2', 'd4'],
    ['d7', 'd5'],
  ]);
  const harness = createAutoRespondingAnalyzerHarness({ evalDelayMs: 18 });
  const analyzer = new StockfishAnalyzer(harness.factory);

  let currentRunId = 0;
  const writes: Array<{ run: number; plyCount: number }> = [];

  const run1Id = ++currentRunId;
  analyzer.stop();
  const review1 = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: game1Moves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => currentRunId !== run1Id,
    onMoveReviewed: ({ reviewedMoves }) => {
      if (currentRunId !== run1Id) return;
      writes.push({ run: 1, plyCount: reviewedMoves.length });
    },
  });

  // Interrupt Review #1 mid-flight with Review #2
  await new Promise((r) => setTimeout(r, 25));
  const run2Id = ++currentRunId;
  analyzer.stop();
  const review2 = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: game2Moves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => currentRunId !== run2Id,
    onMoveReviewed: ({ reviewedMoves }) => {
      if (currentRunId !== run2Id) return;
      writes.push({ run: 2, plyCount: reviewedMoves.length });
    },
  });

  const [res1, res2] = await Promise.all([review1, review2]);
  assert.equal(res1.completed, false);
  assert.equal(res1.cancelled, true);
  assert.equal(res2.completed, true);
  assert.equal(res2.cancelled, false);
  assert.equal(res2.error, null);
  assert.equal(writes[writes.length - 1]?.run, 2);
  assert.equal(writes.filter((w) => w.run === 2).length, 2);
  assert.deepEqual(analyzer.getQueueState(), {
    phase: 'idle',
    isRunning: true,
    backend: 'wasm',
    activeJobMode: null,
    queuedJobMode: null,
    pendingSyncCount: 0,
  });

  analyzer.terminate();
});

test('Scenario 5: Worker runtime crash mid-Review aborts with real error (zero fake evals) and Retry Review auto-reboots and succeeds', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
  ]);
  // Crash on the 3rd go command (during ply 2 evaluation)
  const harness = createAutoRespondingAnalyzerHarness({ crashOnGoNumber: 3, evalDelayMs: 6 });
  const analyzer = new StockfishAnalyzer(harness.factory);

  const failedRun = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => false,
  });

  assert.equal(failedRun.completed, false);
  assert.equal(failedRun.cancelled, false);
  assert.match(failedRun.error ?? '', /WASM runtime trap during review/);
  assert.equal(failedRun.reviewedMoves[1].evalAfter, undefined);
  assert.equal(failedRun.reviewedMoves[2].evalAfter, undefined);
  assert.equal(analyzer.isRunning(), false);
  assert.equal(harness.terminatedWorkers.length, 1);

  // User clicks Retry Review -> StockfishAnalyzer automatically boots worker #2 and completes 100%
  const retryRun = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => false,
  });

  assert.equal(retryRun.completed, true);
  assert.equal(retryRun.cancelled, false);
  assert.equal(retryRun.error, null);
  assert.equal(harness.getBootCount(), 2);
  for (const m of retryRun.reviewedMoves) {
    assert.ok(m.evalAfter);
    assert.ok(m.classification);
  }
  assert.deepEqual(analyzer.getQueueState(), {
    phase: 'idle',
    isRunning: true,
    backend: 'wasm',
    activeJobMode: null,
    queuedJobMode: null,
    pendingSyncCount: 0,
  });

  analyzer.terminate();
});

test('Scenario 6: Chess960 Game Review sends UCI_Chess960=true + Shredder-FEN and classifies O-O (g1h1) accurately', async () => {
  const { applyChess960Move, createChess960Position } = await import('./chess960');
  const pos = createChess960Position(0); // bbqnnrkr
  let curFen = pos.fen;
  let curRights = pos.castlingRights;
  const chess960Moves: MoveRecord[] = [];

  for (const [from, to] of [
    ['f2', 'f4'],
    ['f7', 'f5'],
    ['f1', 'f3'],
    ['f8', 'f6'],
    ['g1', 'h1'], // Chess960 O-O (g1h1)
  ] as const) {
    const res = applyChess960Move(curFen, curRights, from, to);
    assert.ok(res);
    chess960Moves.push({
      ply: chess960Moves.length + 1,
      moveNumber: Math.floor(chess960Moves.length / 2) + 1,
      color: res.color,
      san: res.san,
      uci: res.uci,
      from: res.from,
      to: res.to,
      piece: res.piece,
      captured: res.captured,
      promotion: res.promotion,
      fenBefore: curFen,
      fenAfter: res.fenAfter,
      engineFenAfter: res.shredderFenAfter,
      castlingRights960: res.castlingRightsAfter,
    });
    curFen = res.fenAfter;
    curRights = res.castlingRightsAfter;
  }

  const sentCommands: string[] = [];
  const factory: StockfishWorkerFactory = async (callbacks) => {
    let alive = true;
    const worker: BootableWorkerLike = {
      postMessage(cmd: string) {
        if (!alive) return;
        sentCommands.push(cmd);
        if (cmd === 'isready') {
          setTimeout(() => {
            if (alive) callbacks.onMessage({ data: 'readyok' } as MessageEvent);
          }, 0);
        } else if (cmd.startsWith('go depth ')) {
          setTimeout(() => {
            if (!alive) return;
            callbacks.onMessage({
              data: 'info depth 10 seldepth 11 multipv 1 score cp 25 nodes 400 nps 4000 pv g1h1',
            } as MessageEvent);
            callbacks.onMessage({ data: 'bestmove g1h1' } as MessageEvent);
          }, 2);
        }
      },
      terminate() {
        alive = false;
      },
      addEventListener() {},
      removeEventListener() {},
    };
    return { worker, backend: 'wasm', disposeListeners: () => { alive = false; } };
  };

  const analyzer = new StockfishAnalyzer(factory);
  const reviewRes = await executeMatchReviewPass({
    initialFen: pos.fen,
    initialEngineFen: pos.shredderFen,
    moves: chess960Moves,
    isStandardVariant: false,
    depth: 10,
    evaluatePosition: (fen, depth, engineFen) =>
      analyzer.evaluateOnce(fen, depth, {
        chess960: true,
        engineFen: engineFen ?? fen,
      }),
    isCancelled: () => false,
  });

  assert.equal(reviewRes.completed, true);
  assert.equal(reviewRes.error, null);
  // Must enable UCI_Chess960 and send Shredder-FENs with real castling rights
  assert.ok(sentCommands.includes('setoption name UCI_Chess960 value true'));
  assert.ok(sentCommands.includes(`position fen ${pos.shredderFen}`));
  assert.ok(sentCommands.includes(`position fen ${chess960Moves[4].engineFenAfter}`));
  // Move 5 (O-O, uci g1h1) matches Stockfish bestmove g1h1 -> classified as Best with 100 accuracy
  assert.equal(reviewRes.reviewedMoves[4].san, 'O-O');
  assert.equal(reviewRes.reviewedMoves[4].classification, 'best');

  analyzer.terminate();
});

test('Game Review cancellation after ply 2 preserves reviewed prefix, skips remaining plies, and resumes realtime analysis on the same worker', async () => {
  const sixPlies = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
    ['b8', 'c6'],
    ['f1', 'b5'],
    ['a7', 'a6'],
  ]);
  const harness = createAutoRespondingAnalyzerHarness({ evalDelayMs: 6 });
  const analyzer = new StockfishAnalyzer(harness.factory);

  let cancelled = false;
  let evalCalls = 0;
  const completedPlies: number[] = [];

  const reviewPromise = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sixPlies,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => {
      evalCalls += 1;
      return analyzer.evaluateOnce(fen, depth);
    },
    isCancelled: () => cancelled,
    onMoveReviewed: ({ reviewedMoves }) => {
      const done = reviewedMoves.filter((m) => Boolean(m.classification)).length;
      completedPlies.push(done);
      if (done === 2) {
        cancelled = true;
        analyzer.stop();
      }
    },
  });

  const res = await reviewPromise;
  assert.equal(res.completed, false);
  assert.equal(res.cancelled, true);
  assert.equal(res.error, null);
  assert.deepEqual(completedPlies, [1, 2]);
  // Initial FEN + ply 1 + ply 2 = 3 evaluations only; plies 3..6 MUST NOT be evaluated
  assert.equal(evalCalls, 3);
  assert.ok(res.reviewedMoves[0].classification);
  assert.ok(res.reviewedMoves[1].classification);
  assert.equal(res.reviewedMoves[2].classification, undefined);
  assert.equal(res.reviewedMoves[5].classification, undefined);

  // Realtime analysis must resume cleanly on the same StockfishAnalyzer without rebooting
  const liveDepths: number[] = [];
  await analyzer.analyzePosition(
    sixPlies[5].fenAfter,
    { depth: 12, multiPv: 1 },
    (snap) => {
      liveDepths.push(snap.depth);
    }
  );
  await new Promise((r) => setTimeout(r, 25));

  assert.ok(liveDepths.length >= 1);
  assert.equal(harness.getBootCount(), 1);
  analyzer.terminate();
});

test('Game Review restart recovers immediately after cancellation and replaces completed evaluations cleanly without mutating prior snapshots', async () => {
  const sampleMoves = buildSampleMoves([
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['g1', 'f3'],
    ['b8', 'c6'],
  ]);
  const harness = createAutoRespondingAnalyzerHarness({ evalDelayMs: 10 });
  const analyzer = new StockfishAnalyzer(harness.factory);

  // Part A: Start Review #1, cancel mid-way, then immediately restart Review #2 on the same analyzer
  let activeRun = 1;
  const run1 = activeRun;
  const firstAttempt = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => activeRun !== run1,
  });

  await new Promise((r) => setTimeout(r, 18));
  activeRun += 1;
  analyzer.stop();

  const run2 = activeRun;
  const restartedAttempt = executeMatchReviewPass({
    initialFen: START_FEN,
    moves: sampleMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: (fen, depth) => analyzer.evaluateOnce(fen, depth),
    isCancelled: () => activeRun !== run2,
  });

  const [firstRes, restartedRes] = await Promise.all([firstAttempt, restartedAttempt]);
  assert.equal(firstRes.completed, false);
  assert.equal(firstRes.cancelled, true);
  assert.equal(restartedRes.completed, true);
  assert.equal(restartedRes.cancelled, false);
  assert.equal(restartedRes.error, null);
  assert.equal(restartedRes.reviewedMoves.length, 4);
  for (const m of restartedRes.reviewedMoves) {
    assert.ok(m.classification);
    assert.ok(m.evalAfter);
  }
  assert.deepEqual(analyzer.getQueueState(), {
    phase: 'idle',
    isRunning: true,
    backend: 'wasm',
    activeJobMode: null,
    queuedJobMode: null,
    pendingSyncCount: 0,
  });

  // Part B: Re-run Game Review after completion with new engine evaluations -> isolates prior snapshot cleanly
  const firstPassSnapshot = restartedRes.reviewedMoves.map((m) => ({
    ply: m.ply,
    evalAfter: m.evalAfter,
    accuracy: m.accuracy,
  }));

  const rerunRes = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: restartedRes.reviewedMoves,
    isStandardVariant: true,
    depth: 12,
    evaluatePosition: async (_fen, _depth) => okEval(150, 'e2e4'),
    isCancelled: () => false,
  });

  assert.equal(rerunRes.completed, true);
  assert.equal(rerunRes.error, null);
  assert.deepEqual(rerunRes.reviewedMoves[0].evalAfter, { type: 'cp', value: 150 });
  // Previous completed array MUST remain untouched (no cross-pass mutation)
  assert.deepEqual(
    restartedRes.reviewedMoves.map((m) => ({
      ply: m.ply,
      evalAfter: m.evalAfter,
      accuracy: m.accuracy,
    })),
    firstPassSnapshot
  );

  analyzer.terminate();
});

test('executeMatchReviewPass separates evaluations with different 50-move halfmove clocks while deduplicating identical 5-field keys within a single pass', async () => {
  // Part A: 1. Nf3 Nf6 2. Ng1 Ng8 returns to the starting piece placement, but halfmove clock
  // advanced from 0 to 4 -> MUST NOT reuse the stale halfmove=0 cache entry.
  const repetitionMoves = buildSampleMoves([
    ['g1', 'f3'],
    ['g8', 'f6'],
    ['f3', 'g1'],
    ['f6', 'g8'],
  ]);

  let diffHalfmoveCalls = 0;
  const diffHalfmovePass = await executeMatchReviewPass({
    initialFen: START_FEN,
    moves: repetitionMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: async (fen) => {
      diffHalfmoveCalls += 1;
      const halfmove = Number(fen.split(' ')[4] ?? '0');
      return okEval(halfmove === 0 ? 25 : 10, 'e2e4');
    },
    isCancelled: () => false,
  });

  assert.equal(diffHalfmovePass.completed, true);
  // All 5 positions have distinct halfmove clocks (0, 1, 2, 3, 4) -> 5 distinct evaluations
  assert.equal(diffHalfmoveCalls, 5);
  assert.deepEqual(diffHalfmovePass.reviewedMoves[3].evalAfter, { type: 'cp', value: 10 });

  // Part B: Regression — same piece placement at halfmove=0 (+500cp) vs halfmove=96 (+15cp)
  // MUST NOT reuse the halfmove=0 cached evaluation for halfmove=96.
  const endgameStart = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 40';
  const endgameMid = '4k3/8/8/8/8/8/3R4/4K3 b - - 1 40';
  const endgameNear50 = '4k3/8/8/8/8/8/4R3/4K3 w - - 96 88';
  const halfmoveRegressionMoves: MoveRecord[] = [
    {
      ply: 1,
      moveNumber: 40,
      color: 'w',
      san: 'Rd2',
      uci: 'e2d2',
      from: 'e2',
      to: 'd2',
      piece: 'r',
      fenBefore: endgameStart,
      fenAfter: endgameMid,
    },
    {
      ply: 2,
      moveNumber: 40,
      color: 'b',
      san: 'Kd8',
      uci: 'e8d8',
      from: 'e8',
      to: 'd8',
      piece: 'k',
      fenBefore: endgameMid,
      fenAfter: endgameNear50,
    },
  ];

  const seenHalfmoves: number[] = [];
  const halfmovePass = await executeMatchReviewPass({
    initialFen: endgameStart,
    moves: halfmoveRegressionMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: async (fen) => {
      const hm = Number(fen.split(' ')[4] ?? '0');
      seenHalfmoves.push(hm);
      return okEval(hm >= 96 ? 15 : 500, 'e2d2');
    },
    isCancelled: () => false,
  });

  assert.equal(halfmovePass.completed, true);
  assert.deepEqual(seenHalfmoves, [0, 1, 96]);
  assert.deepEqual(halfmovePass.reviewedMoves[1].evalAfter, { type: 'cp', value: 15 });

  // Part C: Identical 5-field key (same halfmove clock = 0, different fullmove number)
  // deduplicates within a single pass and never leaks across separate passes.
  const sameHalfmoveRepeatFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 52';
  const sameHalfmoveMoves: MoveRecord[] = [
    halfmoveRegressionMoves[0],
    {
      ...halfmoveRegressionMoves[1],
      fenAfter: sameHalfmoveRepeatFen,
    },
  ];

  let pass1Calls = 0;
  const pass1 = await executeMatchReviewPass({
    initialFen: endgameStart,
    moves: sameHalfmoveMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: async () => {
      pass1Calls += 1;
      return okEval(480, 'e2d2');
    },
    isCancelled: () => false,
  });
  assert.equal(pass1.completed, true);
  assert.equal(pass1Calls, 2); // initialFen + ply 1; ply 2 shares exact 5-field key (halfmove=0)

  let pass2Calls = 0;
  const pass2 = await executeMatchReviewPass({
    initialFen: endgameStart,
    moves: sameHalfmoveMoves,
    isStandardVariant: true,
    depth: 12,
    evaluatePosition: async () => {
      pass2Calls += 1;
      return okEval(510, 'e2d2');
    },
    isCancelled: () => false,
  });
  assert.equal(pass2.completed, true);
  assert.equal(pass2Calls, 2);
  assert.deepEqual(pass2.reviewedMoves[1].evalAfter, { type: 'cp', value: 510 });
});

test('executeMatchReviewPass maintains Chess history and detects threefold repetition before evaluating position', async () => {
  // Winning position for White (extra Queen), where players repeat 3 times:
  // Start (occ #1) -> 1. Qa2 Kh8 2. Qa1 Kg8 (occ #2) -> 3. Qa2 Kh8 4. Qa1 Kg8 (occ #3 = threefold!)
  const winningStartFen = '6k1/5ppp/8/8/8/8/5PPP/Q5K1 w - - 0 1';
  const { Chess } = await import('chess.js');
  const game = new Chess(winningStartFen);
  const moveCoords: Array<[string, string]> = [
    ['a1', 'a2'],
    ['g8', 'h8'],
    ['a2', 'a1'],
    ['h8', 'g8'], // ply 4 -> 2nd occurrence (NOT yet threefold)
    ['a1', 'a2'],
    ['g8', 'h8'],
    ['a2', 'a1'],
    ['h8', 'g8'], // ply 8 -> 3rd occurrence (THREEFOLD REPETITION DRAW!)
  ];

  const moves: MoveRecord[] = [];
  for (let i = 0; i < moveCoords.length; i++) {
    const [from, to] = moveCoords[i];
    const fenBefore = game.fen();
    const mv = game.move({ from, to });
    assert.ok(mv);
    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: mv.color,
      san: mv.san,
      uci: `${mv.from}${mv.to}`,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      fenBefore,
      fenAfter: game.fen(),
    });
  }

  // Verify chess.js confirms threefold on the full history at ply 8
  assert.equal(game.isThreefoldRepetition(), true);

  const evaluatedFens: string[] = [];
  const res = await executeMatchReviewPass({
    initialFen: winningStartFen,
    moves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: async (fen) => {
      evaluatedFens.push(fen);
      // Single-FEN Stockfish would see White up a full queen (+900cp) if repetition were ignored!
      return okEval(900, 'a1a8');
    },
    isCancelled: () => false,
  });

  assert.equal(res.completed, true);
  assert.equal(res.error, null);
  // Ply 4 (2nd occurrence) is NOT threefold -> evaluated by engine (+900cp)
  assert.deepEqual(res.reviewedMoves[3].evalAfter, { type: 'cp', value: 900 });
  // Ply 8 (3rd occurrence) MUST be detected as threefold repetition draw (0cp) BEFORE calling Stockfish!
  assert.deepEqual(res.reviewedMoves[7].evalAfter, { type: 'cp', value: 0 });
  assert.equal(evaluatedFens.includes(moves[7].fenAfter), false);
  assert.equal(evaluatedFens.length, 8); // initial + plies 1..7 only; ply 8 skipped engine!

  // Part B: If an imported PGN continues past an unclaimed threefold repetition (ply 9: h3),
  // ply 9 is a brand new position and MUST still be evaluated by Stockfish (not stuck as draw).
  const fenBeforePly9 = game.fen();
  const ply9 = game.move({ from: 'h2', to: 'h3' });
  assert.ok(ply9);
  const extendedMoves: MoveRecord[] = [
    ...moves,
    {
      ply: 9,
      moveNumber: 5,
      color: ply9.color,
      san: ply9.san,
      uci: `${ply9.from}${ply9.to}`,
      from: ply9.from,
      to: ply9.to,
      piece: ply9.piece,
      fenBefore: fenBeforePly9,
      fenAfter: game.fen(),
    },
  ];

  const extendedEvaluatedFens: string[] = [];
  const extRes = await executeMatchReviewPass({
    initialFen: winningStartFen,
    moves: extendedMoves,
    isStandardVariant: true,
    depth: 10,
    evaluatePosition: async (fen) => {
      extendedEvaluatedFens.push(fen);
      return okEval(880, 'a1a8');
    },
    isCancelled: () => false,
  });

  assert.equal(extRes.completed, true);
  assert.deepEqual(extRes.reviewedMoves[7].evalAfter, { type: 'cp', value: 0 });
  assert.deepEqual(extRes.reviewedMoves[8].evalAfter, { type: 'cp', value: 880 });
  assert.equal(extendedEvaluatedFens.includes(extendedMoves[7].fenAfter), false);
  assert.equal(extendedEvaluatedFens.includes(extendedMoves[8].fenAfter), true);
});

test('Chess960 Game Review detects threefold repetition after non-standard Chess960 castling via Shredder-FEN history', async () => {
  const { applyChess960Move, createChess960Position, toShredderFen } = await import('./chess960');
  // Position #518 has standard back-rank, pick a non-standard Chess960 setup with clear castling or construct one:
  // White: Kg1, Rh1, Qa1, Pa2; Black: Kb8, Ra8, Ph7 — White castles g1->h1 (Kg1, Rf1), then repeats moves 3x.
  const pos = createChess960Position(0);
  assert.ok(pos);
  const startFen = 'rk5q/pppppppp/8/8/8/8/PPPPPPPP/6KR w - - 0 1';
  const startRights: { wK: number | null; wQ: number | null; bK: number | null; bQ: number | null } = {
    wK: 7,
    wQ: null,
    bK: null,
    bQ: null,
  };
  const startEngineFen = toShredderFen(startFen, startRights);

  // Move 1: White Chess960 O-O (g1h1), then White/Black repeat Rf1/Re1 + Kc8/Kb8 3 times
  const seq: Array<[string, string]> = [
    ['g1', 'h1'], // ply 1: Chess960 castling (breaks standard chess.js replay, falls back to Shredder-FEN repetition tracking)
    ['b8', 'c8'], // ply 2 (occ #1 of post-castle position)
    ['f1', 'e1'], // ply 3
    ['c8', 'b8'], // ply 4
    ['e1', 'f1'], // ply 5
    ['b8', 'c8'], // ply 6 (occ #2)
    ['f1', 'e1'], // ply 7
    ['c8', 'b8'], // ply 8
    ['e1', 'f1'], // ply 9
    ['b8', 'c8'], // ply 10 (occ #3 -> threefold repetition!)
  ];

  let curFen = startFen;
  let curRights = startRights;
  const moves: MoveRecord[] = [];
  for (let i = 0; i < seq.length; i++) {
    const [from, to] = seq[i];
    const applied = applyChess960Move(curFen, curRights, from as never, to as never);
    assert.ok(applied, `Expected legal Chess960 move ${from}${to} at ply ${i + 1}`);
    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: applied.color,
      san: applied.san,
      uci: applied.uci,
      from: applied.from,
      to: applied.to,
      piece: applied.piece,
      fenBefore: curFen,
      fenAfter: applied.fenAfter,
      engineFenAfter: applied.shredderFenAfter,
      castlingRights960: applied.castlingRightsAfter,
    });
    curFen = applied.fenAfter;
    curRights = applied.castlingRightsAfter;
  }

  const evaluatedEngineFens: string[] = [];
  const res = await executeMatchReviewPass({
    initialFen: startFen,
    initialEngineFen: startEngineFen,
    initialChess960Rights: startRights,
    moves,
    isStandardVariant: false,
    depth: 10,
    evaluatePosition: async (_fen, _depth, engineFen) => {
      evaluatedEngineFens.push(engineFen ?? _fen);
      return okEval(-400, 'f1f2');
    },
    isCancelled: () => false,
  });

  assert.equal(res.completed, true);
  assert.deepEqual(res.reviewedMoves[5].evalAfter, { type: 'cp', value: -400 }); // 2nd occurrence
  assert.deepEqual(res.reviewedMoves[9].evalAfter, { type: 'cp', value: 0 }); // 3rd occurrence -> draw!
  assert.equal(evaluatedEngineFens.includes(moves[9].engineFenAfter!), false);
});

test('Chess960 Game Review does not treat false stalemate as terminal when Chess960 castling is the only legal move (initialFen & fenAfter)', async () => {
  const { Chess } = await import('chess.js');
  const { applyChess960Move, canCastleChess960, toShredderFen } = await import('./chess960');

  // Position where White has Kg1, Rh1, Ph2; Black has Ka8, Rf8, Ra2, Ph3.
  // White is NOT in check and has 0 regular moves (chess.js reports isStalemate() === true),
  // but Chess960 O-O (Kg1 + Rh1 -> Kg1, Rf1) IS strictly legal!
  const rightsWithWK = { wK: 7, wQ: null, bK: null, bQ: null };
  const beforeBlackMoveFen = 'k4r2/8/8/8/8/7p/1r5P/6KR b - - 0 1';
  const beforeBlackEngineFen = toShredderFen(beforeBlackMoveFen, rightsWithWK);

  const ply1 = applyChess960Move(beforeBlackMoveFen, rightsWithWK, 'b2', 'a2');
  assert.ok(ply1);
  // Sanity-check: chess.js alone believes ply1.fenAfter is stalemate, while Chess960 O-O is legal
  assert.equal(new Chess(ply1.fenAfter).isStalemate(), true);
  assert.equal(canCastleChess960(ply1.fenAfter, ply1.castlingRightsAfter, 'k').legal, true);
  assert.equal(ply1.isDraw, false);

  const ply2 = applyChess960Move(ply1.fenAfter, ply1.castlingRightsAfter, 'g1', 'h1');
  assert.ok(ply2);
  assert.equal(ply2.san, 'O-O');
  assert.equal(ply2.uci, 'g1h1');

  const moves: MoveRecord[] = [
    {
      ply: 1,
      moveNumber: 1,
      color: ply1.color,
      san: ply1.san,
      uci: ply1.uci,
      from: ply1.from,
      to: ply1.to,
      piece: ply1.piece,
      fenBefore: beforeBlackMoveFen,
      fenAfter: ply1.fenAfter,
      engineFenAfter: ply1.shredderFenAfter,
      castlingRights960: ply1.castlingRightsAfter,
    },
    {
      ply: 2,
      moveNumber: 2,
      color: ply2.color,
      san: ply2.san,
      uci: ply2.uci,
      from: ply2.from,
      to: ply2.to,
      piece: ply2.piece,
      fenBefore: ply1.fenAfter,
      fenAfter: ply2.fenAfter,
      engineFenAfter: ply2.shredderFenAfter,
      castlingRights960: ply2.castlingRightsAfter,
    },
  ];

  // Part A: False stalemate at ply1.fenAfter must STILL be evaluated by Stockfish, NOT short-circuited to 0cp
  const evaluatedEngineFensA: string[] = [];
  const resA = await executeMatchReviewPass({
    initialFen: beforeBlackMoveFen,
    initialEngineFen: beforeBlackEngineFen,
    initialChess960Rights: rightsWithWK,
    moves,
    isStandardVariant: false,
    depth: 10,
    evaluatePosition: async (_fen, _depth, engineFen) => {
      evaluatedEngineFensA.push(engineFen ?? _fen);
      if (engineFen === ply1.shredderFenAfter) {
        return okEval(-180, 'g1h1');
      }
      return okEval(-175, 'f8f1');
    },
    isCancelled: () => false,
  });

  assert.equal(resA.completed, true);
  assert.equal(resA.error, null);
  assert.equal(evaluatedEngineFensA.length, 3);
  assert.ok(evaluatedEngineFensA.includes(ply1.shredderFenAfter));
  // Real Stockfish eval (-180cp) preserved instead of fake stalemate 0cp, and O-O gets bestMoveBefore = g1h1
  assert.deepEqual(resA.reviewedMoves[0].evalAfter, { type: 'cp', value: -180 });
  assert.equal(resA.reviewedMoves[1].bestMoveBefore, 'g1h1');
  assert.equal(resA.reviewedMoves[1].classification, 'best');

  // Part B: False stalemate directly at initialFen must ALSO be sent to evaluatePosition
  const evaluatedEngineFensB: string[] = [];
  const resB = await executeMatchReviewPass({
    initialFen: ply1.fenAfter,
    initialEngineFen: ply1.shredderFenAfter,
    initialChess960Rights: ply1.castlingRightsAfter,
    moves: [{ ...moves[1], ply: 1 }],
    isStandardVariant: false,
    depth: 10,
    evaluatePosition: async (_fen, _depth, engineFen) => {
      evaluatedEngineFensB.push(engineFen ?? _fen);
      return okEval(-180, 'g1h1');
    },
    isCancelled: () => false,
  });

  assert.equal(resB.completed, true);
  assert.equal(evaluatedEngineFensB.length, 2);
  assert.equal(evaluatedEngineFensB[0], ply1.shredderFenAfter);
  assert.equal(resB.reviewedMoves[0].bestMoveBefore, 'g1h1');
  assert.equal(resB.reviewedMoves[0].classification, 'best');
});

test('Chess960 Game Review detects true stalemate when neither regular moves nor Chess960 castling exist, and supports custom hasLegalChess960Move callback', async () => {
  const { applyChess960Move } = await import('./chess960');

  // Same geometry, but White has NO castling rights -> 1... Ra2 creates a genuine stalemate
  const noRights = { wK: null, wQ: null, bK: null, bQ: null };
  const beforeBlackMoveFen = 'k4r2/8/8/8/8/7p/1r5P/6KR b - - 0 1';
  const ply1 = applyChess960Move(beforeBlackMoveFen, noRights, 'b2', 'a2');
  assert.ok(ply1);
  assert.equal(ply1.isDraw, true);

  const stalemateMoves: MoveRecord[] = [
    {
      ply: 1,
      moveNumber: 1,
      color: ply1.color,
      san: ply1.san,
      uci: ply1.uci,
      from: ply1.from,
      to: ply1.to,
      piece: ply1.piece,
      fenBefore: beforeBlackMoveFen,
      fenAfter: ply1.fenAfter,
      engineFenAfter: ply1.shredderFenAfter,
      castlingRights960: ply1.castlingRightsAfter,
    },
  ];

  // Part A: True stalemate -> skips evaluatePosition on ply1.fenAfter and records 0cp directly
  let evalCallsTrueStalemate = 0;
  const trueStalemateRes = await executeMatchReviewPass({
    initialFen: beforeBlackMoveFen,
    initialEngineFen: beforeBlackMoveFen,
    initialChess960Rights: noRights,
    moves: stalemateMoves,
    isStandardVariant: false,
    depth: 10,
    evaluatePosition: async () => {
      evalCallsTrueStalemate += 1;
      return okEval(-500, 'f8f1');
    },
    isCancelled: () => false,
  });

  assert.equal(trueStalemateRes.completed, true);
  assert.equal(evalCallsTrueStalemate, 1); // Only initialFen evaluated; terminal stalemate resolved directly
  assert.deepEqual(trueStalemateRes.reviewedMoves[0].evalAfter, { type: 'cp', value: 0 });

  // Part B: Custom hasLegalChess960Move callback can override stalemate check explicitly
  let callbackInvocations = 0;
  let evalCallsWithCallback = 0;
  const callbackRes = await executeMatchReviewPass({
    initialFen: beforeBlackMoveFen,
    moves: stalemateMoves,
    isStandardVariant: false,
    depth: 10,
    hasLegalChess960Move: () => {
      callbackInvocations += 1;
      return true;
    },
    evaluatePosition: async () => {
      evalCallsWithCallback += 1;
      return okEval(-210, 'g1h1');
    },
    isCancelled: () => false,
  });

  assert.equal(callbackRes.completed, true);
  assert.equal(callbackInvocations, 1);
  assert.equal(evalCallsWithCallback, 2);
  assert.deepEqual(callbackRes.reviewedMoves[0].evalAfter, { type: 'cp', value: -210 });
});





