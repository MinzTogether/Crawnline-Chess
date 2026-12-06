import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUciGoCommand,
  buildUciPositionCommand,
  buildUciSetOptionCommand,
  calculateAverageAccuracy,
  classifyMove,
  evalToBarPercent,
  evalToWhiteWinProbability,
  formatEvalScore,
  getSideToMoveFromFen,
  isValidFenString,
  parseBestMoveLine,
  parseUciInfoLine,
} from './uciParser';

test('parseUciInfoLine parses centipawn score for White and normalizes Black perspective', () => {
  const whiteLine =
    'info depth 16 seldepth 22 multipv 1 score cp 48 nodes 124500 nps 620000 pv e2e4 e7e5 g1f3';
  const parsedW = parseUciInfoLine(whiteLine, 'w');
  assert.ok(parsedW);
  assert.equal(parsedW.depth, 16);
  assert.equal(parsedW.seldepth, 22);
  assert.equal(parsedW.multipv, 1);
  assert.deepEqual(parsedW.score, { type: 'cp', value: 48 });
  assert.deepEqual(parsedW.pvUci, ['e2e4', 'e7e5', 'g1f3']);

  const blackLine =
    'info depth 14 seldepth 19 multipv 2 score cp 120 nodes 90000 nps 510000 pv c7c5 g1f3';
  const parsedB = parseUciInfoLine(blackLine, 'b');
  assert.ok(parsedB);
  assert.equal(parsedB.multipv, 2);
  assert.deepEqual(parsedB.score, { type: 'cp', value: -120 });
});

test('parseUciInfoLine parses forced mate scores accurately for both colors', () => {
  const mateW = 'info depth 20 multipv 1 score mate 3 nodes 50000 pv d1h5 g7g6 h5e5';
  const parsedW = parseUciInfoLine(mateW, 'w');
  assert.ok(parsedW);
  assert.deepEqual(parsedW.score, { type: 'mate', value: 3 });

  const mateB = 'info depth 20 multipv 1 score mate 2 nodes 50000 pv d8h4 g2g3 h4e4';
  const parsedB = parseUciInfoLine(mateB, 'b');
  assert.ok(parsedB);
  assert.deepEqual(parsedB.score, { type: 'mate', value: -2 });
});

test('parseBestMoveLine extracts bestmove and ponder', () => {
  assert.deepEqual(parseBestMoveLine('bestmove e2e4 ponder e7e5'), {
    bestMove: 'e2e4',
    ponder: 'e7e5',
  });
  assert.deepEqual(parseBestMoveLine('bestmove (none)'), {
    bestMove: null,
    ponder: null,
  });
});

test('evalToWhiteWinProbability, evalToBarPercent, and formatEvalScore behave monotonically', () => {
  assert.equal(Math.round(evalToWhiteWinProbability({ type: 'cp', value: 0 })), 50);
  assert.ok(evalToWhiteWinProbability({ type: 'cp', value: 300 }) > 70);
  assert.ok(evalToWhiteWinProbability({ type: 'cp', value: -300 }) < 30);
  assert.equal(evalToBarPercent({ type: 'mate', value: 2 }), 100);
  assert.equal(evalToBarPercent({ type: 'mate', value: -1 }), 0);

  assert.equal(formatEvalScore({ type: 'cp', value: 145 }), '+1.5');
  assert.equal(formatEvalScore({ type: 'cp', value: -230 }, true), '-2.30');
  assert.equal(formatEvalScore({ type: 'cp', value: 1478 }, false, true), '+15');
  assert.equal(formatEvalScore({ type: 'cp', value: -1120 }, false, true), '-11');
  assert.equal(formatEvalScore({ type: 'mate', value: 4 }), 'M4');
  assert.equal(formatEvalScore({ type: 'mate', value: -2 }), '-M2');
});

test('classifyMove differentiates book, best, inaccuracy, and blunder', () => {
  const book = classifyMove({
    evalBefore: { type: 'cp', value: 20 },
    evalAfter: { type: 'cp', value: 20 },
    mover: 'w',
    playedUci: 'e2e4',
    bestUci: 'e2e4',
    isBook: true,
  });
  assert.equal(book.classification, 'book');
  assert.equal(book.accuracy, 100);

  const best = classifyMove({
    evalBefore: { type: 'cp', value: 50 },
    evalAfter: { type: 'cp', value: 50 },
    mover: 'w',
    playedUci: 'g1f3',
    bestUci: 'g1f3',
  });
  assert.equal(best.classification, 'best');

  const blunder = classifyMove({
    evalBefore: { type: 'cp', value: 180 },
    evalAfter: { type: 'cp', value: -350 },
    mover: 'w',
    playedUci: 'f2f3',
    bestUci: 'e2e4',
  });
  assert.equal(blunder.classification, 'blunder');
  assert.ok(blunder.accuracy < 40);

  const brilliant = classifyMove({
    evalBefore: { type: 'cp', value: 90 },
    evalAfter: { type: 'cp', value: 260 },
    mover: 'w',
    playedUci: 'c4f7',
    bestUci: 'c4f7',
    isSacrifice: true,
  });
  assert.equal(brilliant.classification, 'brilliant');
  assert.equal(brilliant.accuracy, 100);

  assert.equal(calculateAverageAccuracy([100, 80, 90]), 90);
  assert.equal(calculateAverageAccuracy([]), null);
});

test('parseUciInfoLine ignores noisy aspiration lowerbound and upperbound lines', () => {
  const lower = 'info depth 14 seldepth 21 multipv 1 score cp 340 lowerbound nodes 54000 pv d1h5';
  const upper = 'info depth 14 seldepth 21 multipv 1 score cp -220 upperbound nodes 54000 pv e7e5';
  assert.equal(parseUciInfoLine(lower, 'w'), null);
  assert.equal(parseUciInfoLine(upper, 'b'), null);
});

test('evalToWhiteWinProbability and calculateAverageAccuracy guard NaN, Infinity, and out-of-range values', () => {
  assert.equal(evalToWhiteWinProbability({ type: 'cp', value: Number.NaN }), 50);
  assert.equal(evalToWhiteWinProbability({ type: 'cp', value: Number.POSITIVE_INFINITY }), 100);
  assert.equal(evalToWhiteWinProbability({ type: 'cp', value: Number.NEGATIVE_INFINITY }), 0);

  assert.equal(calculateAverageAccuracy([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]), null);
  assert.equal(calculateAverageAccuracy([Number.NaN, 150, -20, 80]), 60);
});

test('classifyMove awards brilliant for equalizing and near-zero-loss tactical sacrifices but not trivial wins or non-sacrifices', () => {
  const equalizingSac = classifyMove({
    evalBefore: { type: 'cp', value: -140 },
    evalAfter: { type: 'cp', value: 0 },
    mover: 'w',
    playedUci: 'd1h5',
    bestUci: 'd1h5',
    isSacrifice: true,
  });
  assert.equal(equalizingSac.classification, 'brilliant');
  assert.equal(equalizingSac.accuracy, 100);

  const liveTiedSac = classifyMove({
    evalBefore: { type: 'cp', value: 120 },
    evalAfter: { type: 'cp', value: 118 },
    mover: 'w',
    playedUci: 'b3b8',
    bestUci: null,
    isSacrifice: true,
  });
  assert.equal(liveTiedSac.classification, 'brilliant');

  const alreadyCrushingSac = classifyMove({
    evalBefore: { type: 'cp', value: 900 },
    evalAfter: { type: 'cp', value: 920 },
    mover: 'w',
    playedUci: 'd1d8',
    bestUci: 'd1d8',
    isSacrifice: true,
  });
  assert.equal(alreadyCrushingSac.classification, 'best');

  const losingSac = classifyMove({
    evalBefore: { type: 'cp', value: -300 },
    evalAfter: { type: 'cp', value: -290 },
    mover: 'w',
    playedUci: 'f3e5',
    bestUci: 'f3e5',
    isSacrifice: true,
  });
  assert.equal(losingSac.classification, 'best');
});

test('isValidFenString, getSideToMoveFromFen, and UCI command builders format UCI protocol strings accurately', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const blackFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
  assert.equal(isValidFenString(startFen), true);
  assert.equal(isValidFenString(blackFen), true);
  assert.equal(isValidFenString('invalid-fen'), false);
  assert.equal(isValidFenString('8/8/8/8/8/8/8/7 w - - 0 1'), false);

  assert.equal(getSideToMoveFromFen(startFen), 'w');
  assert.equal(getSideToMoveFromFen(blackFen), 'b');

  assert.equal(buildUciSetOptionCommand('MultiPV', 3), 'setoption name MultiPV value 3');
  assert.equal(buildUciSetOptionCommand('UCI_Chess960', true), 'setoption name UCI_Chess960 value true');
  assert.equal(buildUciPositionCommand(startFen), `position fen ${startFen}`);
  assert.equal(
    buildUciPositionCommand('startpos', ['e2e4', 'e7e5', 'g1f3']),
    'position startpos moves e2e4 e7e5 g1f3'
  );
  assert.equal(buildUciGoCommand({ depth: 16 }), 'go depth 16');
  assert.equal(buildUciGoCommand({ depth: 12, moveTimeMs: 450 }), 'go depth 12 movetime 450');
  assert.equal(buildUciGoCommand({ infinite: true }), 'go infinite');
});
