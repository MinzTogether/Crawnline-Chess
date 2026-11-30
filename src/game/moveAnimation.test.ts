import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  computeMoveAnimation,
  getGameOverModalDelayMs,
  resolveBoardOutcomeAnimation,
} from './moveAnimation';

test('computeMoveAnimation computes accurate slide vector and SVG trail for standard move', () => {
  const result = computeMoveAnimation({
    lastMove: { from: 'e2', to: 'e4', piece: 'p', color: 'w', san: 'e4' },
    orientation: 'w',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  });

  assert.ok(result);
  assert.equal(result.primary.square, 'e4');
  assert.equal(result.primary.distanceSquares, 2);
  assert.equal(result.trail.x1, 450);
  assert.equal(result.trail.y1, 650);
  assert.equal(result.trail.x2, 450);
  assert.equal(result.trail.y2, 450);
  assert.equal(result.isCapture, false);
  assert.equal(result.isCastle, false);
  assert.equal(result.isPromotion, false);
  assert.equal(result.capturedGhost, null);
  assert.equal(result.secondaryRook, null);
});

test('computeMoveAnimation flips coordinates and banking tilt correctly for black orientation', () => {
  const result = computeMoveAnimation({
    lastMove: { from: 'g1', to: 'f3', piece: 'n', color: 'w', san: 'Nf3' },
    orientation: 'b',
    fenAfter: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1',
  });

  assert.ok(result);
  // From Black's perspective, g1 is col 1 row 0, f3 is col 2 row 2 => moving right (+1) and down (+2)
  assert.equal(result.primary.tiltSign, 1);
  assert.equal(result.trail.x1, 150);
  assert.equal(result.trail.y1, 50);
  assert.equal(result.trail.x2, 250);
  assert.equal(result.trail.y2, 250);
});

test('computeMoveAnimation computes captured piece ghost and directional knockback on capture', () => {
  const fenBefore = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const fenAfter = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
  const result = computeMoveAnimation({
    lastMove: {
      from: 'e4',
      to: 'd5',
      piece: 'p',
      color: 'w',
      captured: 'p',
      san: 'exd5',
      fenBefore,
    },
    orientation: 'w',
    fenAfter,
  });

  assert.ok(result);
  assert.equal(result.isCapture, true);
  assert.ok(result.capturedGhost);
  assert.equal(result.capturedGhost.square, 'd5');
  assert.deepEqual(result.capturedGhost.piece, { type: 'p', color: 'b' });
  // Moving up-left (-1, -1) -> negative knockX and negative rotation
  assert.ok(result.capturedGhost.knockX.startsWith('-'));
  assert.ok(result.capturedGhost.knockRot.startsWith('-'));
});

test('computeMoveAnimation detects en passant captured pawn square accurately', () => {
  const fenBefore = 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3';
  const fenAfter = 'rnbqkbnr/ppp1p1pp/5P2/3p4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3';
  const result = computeMoveAnimation({
    lastMove: {
      from: 'e5',
      to: 'f6',
      piece: 'p',
      color: 'w',
      captured: 'p',
      san: 'exf6',
      fenBefore,
    },
    orientation: 'w',
    fenAfter,
  });

  assert.ok(result);
  assert.ok(result.capturedGhost);
  // En passant captures the pawn on f5, not destination f6!
  assert.equal(result.capturedGhost.square, 'f5');
  assert.deepEqual(result.capturedGhost.piece, { type: 'p', color: 'b' });
});

test('computeMoveAnimation tracks synchronized rook glide for Standard and Chess960 castling', () => {
  const stdBefore = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  const stdAfter = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4';
  const stdCastle = computeMoveAnimation({
    lastMove: { from: 'e1', to: 'g1', piece: 'k', color: 'w', san: 'O-O', fenBefore: stdBefore },
    orientation: 'w',
    fenAfter: stdAfter,
  });

  assert.ok(stdCastle);
  assert.equal(stdCastle.isCastle, true);
  assert.ok(stdCastle.secondaryRook);
  assert.equal(stdCastle.secondaryRook.square, 'f1');
  assert.equal(stdCastle.secondaryRook.distanceSquares, 2); // h1 -> f1

  // Chess960 castling: King on b1, Rook on g1 -> King to g1, Rook to f1
  const c960Before = '4k3/8/8/8/8/8/8/1K4R1 w - - 0 1';
  const c960After = '4k3/8/8/8/8/8/8/5RK1 b - - 1 1';
  const c960Castle = computeMoveAnimation({
    lastMove: { from: 'b1', to: 'g1', piece: 'k', color: 'w', san: 'O-O', fenBefore: c960Before },
    orientation: 'w',
    fenAfter: c960After,
  });

  assert.ok(c960Castle);
  assert.equal(c960Castle.isCastle, true);
  assert.ok(c960Castle.secondaryRook);
  assert.equal(c960Castle.secondaryRook.square, 'f1');
  assert.equal(c960Castle.secondaryRook.distanceSquares, 1); // g1 -> f1
});

test('computeMoveAnimation flags promotions cleanly', () => {
  const result = computeMoveAnimation({
    lastMove: { from: 'a7', to: 'a8', piece: 'p', color: 'w', promotion: 'q', san: 'a8=Q+' },
    orientation: 'w',
    fenAfter: 'Q6k/8/8/8/8/8/8/4K3 b - - 0 1',
  });

  assert.ok(result);
  assert.equal(result.isPromotion, true);
});

test('resolveBoardOutcomeAnimation detects Fool Mate checkmate, locates both kings, and topples away from attacker', () => {
  // Fool's Mate: 1. f3 e5 2. g4 Qh4#
  const foolsMateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
  const chess = new Chess(foolsMateFen);

  const outcome = resolveBoardOutcomeAnimation({
    chess,
    fen: foolsMateFen,
    orientation: 'w',
    lastMove: { from: 'd8', to: 'h4', piece: 'q', color: 'b', san: 'Qh4#' },
  });

  assert.ok(outcome);
  assert.equal(outcome.kind, 'checkmate');
  assert.equal(outcome.defeatedKingColor, 'w');
  assert.equal(outcome.defeatedKingSquare, 'e1');
  assert.equal(outcome.winnerKingColor, 'b');
  assert.equal(outcome.winnerKingSquare, 'e8');
  // Delivering Queen is on h4 (col 7) to the right of White King e1 (col 4) -> topple left (-1)
  assert.equal(outcome.toppleDirection, -1);
});

test('resolveBoardOutcomeAnimation keeps fallen king inward on outer files and supports resign/timeout', () => {
  // Back-rank checkmate with Black King on h8 (col 7 from White's view) -> must topple inward (-1)
  const h8MateFen = '4R2k/6pp/8/8/8/8/8/6K1 b - - 0 1';
  const mateOutcome = resolveBoardOutcomeAnimation({
    chess: new Chess(h8MateFen),
    fen: h8MateFen,
    orientation: 'w',
    lastMove: { from: 'e1', to: 'e8', piece: 'r', color: 'w', san: 'Re8#' },
  });
  assert.ok(mateOutcome);
  assert.equal(mateOutcome.defeatedKingSquare, 'h8');
  assert.equal(mateOutcome.toppleDirection, -1);

  // Starting position with no outcome returns null
  const startChess = new Chess();
  assert.equal(
    resolveBoardOutcomeAnimation({ chess: startChess, fen: startChess.fen(), orientation: 'w' }),
    null
  );

  // Explicit resignation tips the losing king over
  const resignOutcome = resolveBoardOutcomeAnimation({
    chess: startChess,
    fen: startChess.fen(),
    orientation: 'w',
    boardOutcome: { kind: 'resign', loser: 'w', winner: 'b' },
  });
  assert.ok(resignOutcome);
  assert.equal(resignOutcome.kind, 'resign');
  assert.equal(resignOutcome.defeatedKingColor, 'w');
  assert.equal(resignOutcome.defeatedKingSquare, 'e1');
  assert.equal(resignOutcome.winnerKingSquare, 'e8');

  // Explicit draw returns null (no fallen king)
  assert.equal(
    resolveBoardOutcomeAnimation({
      chess: startChess,
      fen: startChess.fen(),
      orientation: 'w',
      boardOutcome: { kind: 'draw' },
    }),
    null
  );
});

test('getGameOverModalDelayMs scales cleanly across checkmate, decisive end, draw, and disabled states', () => {
  assert.equal(
    getGameOverModalDelayMs({
      animationLevel: 'smooth',
      checkmateAnimation: true,
      reason: 'Checkmate',
      isDecisive: true,
    }),
    1150
  );
  assert.equal(
    getGameOverModalDelayMs({
      animationLevel: 'smooth',
      checkmateAnimation: true,
      reason: 'Resignation',
      isDecisive: true,
    }),
    720
  );
  assert.equal(
    getGameOverModalDelayMs({
      animationLevel: 'smooth',
      checkmateAnimation: true,
      reason: 'Stalemate',
      isDecisive: false,
    }),
    300
  );
  assert.equal(
    getGameOverModalDelayMs({
      animationLevel: 'off',
      checkmateAnimation: true,
      reason: 'Checkmate',
      isDecisive: true,
    }),
    0
  );
  assert.equal(
    getGameOverModalDelayMs({
      animationLevel: 'smooth',
      checkmateAnimation: false,
      reason: 'Checkmate',
      isDecisive: true,
    }),
    0
  );
});

