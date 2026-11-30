import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_EVAL_CACHE_SIZE,
  MIN_STABLE_DEPTH,
  positionKeyFromFen,
  stabilizeEvaluation,
  type CachedEvalEntry,
} from './evalStabilizer';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

test('positionKeyFromFen ignores fullmove number while preserving 50-move halfmove clock', () => {
  const sameHalfmoveA = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const sameHalfmoveB = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 12';
  assert.equal(positionKeyFromFen(sameHalfmoveA), positionKeyFromFen(sameHalfmoveB));

  const diffHalfmoveEarly = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 40';
  const diffHalfmoveNear50 = '4k3/8/8/8/8/8/4R3/4K3 w - - 96 88';
  const diffHalfmoveAt50 = '4k3/8/8/8/8/8/4R3/4K3 w - - 100 90';
  assert.notEqual(positionKeyFromFen(diffHalfmoveEarly), positionKeyFromFen(diffHalfmoveNear50));
  assert.notEqual(positionKeyFromFen(diffHalfmoveNear50), positionKeyFromFen(diffHalfmoveAt50));
});

test('stabilizeEvaluation does not reuse a cached evaluation when the 50-move halfmove clock differs', () => {
  const cache = new Map<string, CachedEvalEntry>();
  const earlyEndgameFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 40';
  const nearFiftyMoveFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 98 89';
  const atFiftyMoveFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 100 90';

  // Seed cache with deep winning score at halfmove = 0
  cache.set(positionKeyFromFen(earlyEndgameFen), { score: { type: 'cp', value: 650 }, depth: 18 });

  // Evaluating the same pieces at halfmove = 98 must NOT inherit the depth-18 +650cp cache entry
  const near50Res = stabilizeEvaluation({
    fen: nearFiftyMoveFen,
    incomingScore: { type: 'cp', value: 10 },
    incomingDepth: 10,
    isSearching: true,
    cache,
    displayed: { fen: null, score: null, depth: 0 },
  });
  assert.deepEqual(near50Res.score, { type: 'cp', value: 10 });
  assert.equal(near50Res.depth, 10);

  // Evaluating at halfmove = 100 (50-move draw) must resolve cleanly to 0cp without cache collision
  const at50Res = stabilizeEvaluation({
    fen: atFiftyMoveFen,
    incomingScore: { type: 'cp', value: 0 },
    incomingDepth: 0,
    isSearching: false,
    cache,
    displayed: { fen: nearFiftyMoveFen, score: { type: 'cp', value: 10 }, depth: 10 },
  });
  assert.deepEqual(at50Res.score, { type: 'cp', value: 0 });
  assert.equal(at50Res.barPercent, 50);

  // Original halfmove = 0 cache entry remains intact and separate
  assert.deepEqual(cache.get(positionKeyFromFen(earlyEndgameFen)), {
    score: { type: 'cp', value: 650 },
    depth: 18,
  });
});

test('stabilizeEvaluation ignores shallow depth spikes when a deeper cached score exists', () => {
  const cache = new Map<string, CachedEvalEntry>();
  cache.set(positionKeyFromFen(AFTER_E4_FEN), { score: { type: 'cp', value: 35 }, depth: 14 });

  const res = stabilizeEvaluation({
    fen: AFTER_E4_FEN,
    incomingScore: { type: 'cp', value: 420 }, // noisy depth-2 horizon spike
    incomingDepth: 2,
    isSearching: true,
    cache,
    displayed: { fen: AFTER_E4_FEN, score: { type: 'cp', value: 35 }, depth: 14 },
  });

  assert.deepEqual(res.score, { type: 'cp', value: 35 });
  assert.equal(res.depth, 14);
});

test('stabilizeEvaluation holds previous score smoothly while waiting for depth 4 on a new position', () => {
  const cache = new Map<string, CachedEvalEntry>();

  const res = stabilizeEvaluation({
    fen: AFTER_E4_FEN,
    incomingScore: { type: 'cp', value: -250 }, // depth 2 noise on new move
    incomingDepth: 2,
    isSearching: true,
    cache,
    displayed: { fen: START_FEN, score: { type: 'cp', value: 25 }, depth: 12 },
  });

  assert.deepEqual(res.score, { type: 'cp', value: 25 });
  assert.equal(res.isStabilizing, true);
});

test('stabilizeEvaluation absorbs sub-deadband centipawn micro-jitter on the same FEN', () => {
  const cache = new Map<string, CachedEvalEntry>();
  cache.set(positionKeyFromFen(AFTER_E4_FEN), { score: { type: 'cp', value: 40 }, depth: 8 });

  const res = stabilizeEvaluation({
    fen: AFTER_E4_FEN,
    incomingScore: { type: 'cp', value: 46 }, // only +6cp change while searching depth 9
    incomingDepth: 9,
    isSearching: true,
    cache,
    displayed: { fen: AFTER_E4_FEN, score: { type: 'cp', value: 40 }, depth: 8 },
  });

  // Held at 40cp to prevent trembling
  assert.deepEqual(res.score, { type: 'cp', value: 40 });
});

test('stabilizeEvaluation immediately reflects forced mate and terminal positions', () => {
  const cache = new Map<string, CachedEvalEntry>();
  cache.set(positionKeyFromFen(AFTER_E4_FEN), { score: { type: 'cp', value: 120 }, depth: 12 });

  const mateRes = stabilizeEvaluation({
    fen: AFTER_E4_FEN,
    incomingScore: { type: 'mate', value: 3 },
    incomingDepth: MIN_STABLE_DEPTH + 6,
    isSearching: true,
    cache,
    displayed: { fen: AFTER_E4_FEN, score: { type: 'cp', value: 120 }, depth: 12 },
  });

  assert.deepEqual(mateRes.score, { type: 'mate', value: 3 });
  assert.equal(mateRes.barPercent, 100);

  const terminalRes = stabilizeEvaluation({
    fen: AFTER_E4_FEN,
    incomingScore: { type: 'mate', value: -1 },
    incomingDepth: 0,
    isSearching: false,
    cache,
    displayed: { fen: AFTER_E4_FEN, score: { type: 'cp', value: 120 }, depth: 12 },
  });

  assert.deepEqual(terminalRes.score, { type: 'mate', value: -1 });
  assert.equal(terminalRes.barPercent, 0);
});

test('stabilizeEvaluation bounds evaluation cache to MAX_EVAL_CACHE_SIZE with LRU eviction', () => {
  const cache = new Map<string, CachedEvalEntry>();
  const totalInserts = MAX_EVAL_CACHE_SIZE + 25;

  for (let i = 0; i < totalInserts; i++) {
    // Vary board part uniquely so positionKeyFromFen is distinct per entry
    const uniqueFen = `pos-${i} w - - 0 1`;
    stabilizeEvaluation({
      fen: uniqueFen,
      incomingScore: { type: 'cp', value: i },
      incomingDepth: MIN_STABLE_DEPTH + 4,
      isSearching: false,
      cache,
      displayed: { fen: null, score: null, depth: 0 },
    });
  }

  assert.equal(cache.size, MAX_EVAL_CACHE_SIZE);
  // Oldest entries should have been evicted while newest remain
  assert.equal(cache.has('pos-0 w - - 0'), false);
  assert.equal(cache.has(`pos-${totalInserts - 1} w - - 0`), true);
});
