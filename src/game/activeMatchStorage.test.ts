import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearActiveMatch,
  isEligibleForActiveMatchSave,
  loadActiveMatch,
  sanitizeSavedActiveMatch,
  saveActiveMatch,
  type SavedActiveMatch,
} from './activeMatchStorage';
import { applyChess960Move } from './chess960';
import { createClockState } from './clock';
import { computeLiveClockSnapshot } from '../hooks/useMatchClock';
import type { StorageLike } from '../types/preferences';

function createMemoryStorage(): StorageLike & { removeItem: (key: string) => void } {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

function createSampleActiveMatch(overrides?: Partial<SavedActiveMatch>): SavedActiveMatch {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const afterE4Fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  return {
    matchId: 'active-match-123',
    savedAt: 1730000000000,
    mode: 'stockfish',
    variant: 'standard',
    randomStyle: 'all',
    chess960Id: null,
    initialChess960Rights: null,
    initialFen: startFen,
    positionLabel: null,
    humanColor: 'w',
    orientation: 'w',
    matchSettings: {
      mode: 'stockfish',
      playerSide: 'w',
      stockfishLevelId: 'club',
      timeControlId: '10+0',
      variant: 'standard',
    },
    moves: [
      {
        ply: 1,
        moveNumber: 1,
        color: 'w',
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        piece: 'p',
        fenBefore: startFen,
        fenAfter: afterE4Fen,
      },
    ],
    whiteClock: 594,
    blackClock: 600,
    incrementSeconds: 0,
    whiteName: 'Player',
    blackName: 'Stockfish 1600',
    ...overrides,
  };
}

test('isEligibleForActiveMatchSave only allows unfinished stockfish and local matches with >= 1 move', () => {
  assert.equal(
    isEligibleForActiveMatchSave({ activeMode: 'stockfish', isGameOver: false, movesCount: 1 }),
    true
  );
  assert.equal(
    isEligibleForActiveMatchSave({ activeMode: 'local', isGameOver: false, movesCount: 4 }),
    true
  );
  assert.equal(
    isEligibleForActiveMatchSave({ activeMode: 'analysis', isGameOver: false, movesCount: 5 }),
    false
  );
  assert.equal(
    isEligibleForActiveMatchSave({ activeMode: 'stockfish', isGameOver: true, movesCount: 12 }),
    false
  );
  assert.equal(
    isEligibleForActiveMatchSave({ activeMode: 'local', isGameOver: false, movesCount: 0 }),
    false
  );
});

test('saveActiveMatch, loadActiveMatch, and clearActiveMatch round-trip and partition by UID', () => {
  const storage = createMemoryStorage();
  const guestMatch = createSampleActiveMatch({ matchId: 'guest-match', mode: 'local' });
  const userMatch = createSampleActiveMatch({ matchId: 'user-a-match', mode: 'stockfish' });

  assert.equal(saveActiveMatch(guestMatch, storage, null), true);
  assert.equal(saveActiveMatch(userMatch, storage, 'uid-user-a'), true);

  const loadedGuest = loadActiveMatch(storage, null);
  const loadedUserA = loadActiveMatch(storage, 'uid-user-a');
  const loadedUserB = loadActiveMatch(storage, 'uid-user-b');

  assert.ok(loadedGuest);
  assert.equal(loadedGuest.matchId, 'guest-match');
  assert.equal(loadedGuest.mode, 'local');

  assert.ok(loadedUserA);
  assert.equal(loadedUserA.matchId, 'user-a-match');
  assert.equal(loadedUserA.mode, 'stockfish');
  assert.equal(loadedUserA.whiteClock, 594);

  assert.equal(loadedUserB, null);

  clearActiveMatch(storage, 'uid-user-a');
  assert.equal(loadActiveMatch(storage, 'uid-user-a'), null);
  assert.ok(loadActiveMatch(storage, null));
});

test('sanitizeSavedActiveMatch rejects analysis mode, empty moves, invalid FENs, or finished checkmate positions', () => {
  const valid = createSampleActiveMatch();
  assert.ok(sanitizeSavedActiveMatch(valid));

  assert.equal(
    sanitizeSavedActiveMatch({ ...valid, mode: 'analysis' }),
    null
  );

  assert.equal(
    sanitizeSavedActiveMatch({ ...valid, moves: [] }),
    null
  );

  assert.equal(
    sanitizeSavedActiveMatch({ ...valid, initialFen: 'not-a-valid-fen' }),
    null
  );

  const foolsMateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
  assert.equal(
    sanitizeSavedActiveMatch({
      ...valid,
      moves: [
        {
          ...valid.moves[0],
          fenAfter: foolsMateFen,
        },
      ],
    }),
    null
  );
});

test('P2 — sanitizeSavedActiveMatch preserves Chess960 active match when Chess960 castling is the only legal move escaping stalemate', () => {
  // Before Black's move 1...Qb3->b2, White has Kg1, Rh1, h2 blocked by Black's h3, Rf8, Qb2.
  // After 1...Qb2, White has NO standard legal moves (new Chess(fenAfter).isGameOver() === true),
  // EXCEPT that White holds wK=7 Chess960 castling right allowing O-O (Kg1 stays on g1, Rh1->f1).
  const initial960Fen = 'k4r2/8/8/8/8/1q5p/7P/6KR b - - 0 1';
  const initialRights = { wK: 7, wQ: null, bK: null, bQ: null };
  const appliedBlackMove = applyChess960Move(initial960Fen, initialRights, 'b3', 'b2');
  assert.ok(appliedBlackMove);

  const match960 = createSampleActiveMatch({
    variant: 'chess960',
    chess960Id: 312,
    initialChess960Rights: initialRights,
    initialFen: initial960Fen,
    matchSettings: {
      mode: 'stockfish',
      playerSide: 'w',
      stockfishLevelId: 'club',
      timeControlId: '10+0',
      variant: 'chess960',
      chess960Id: 312,
    },
    moves: [
      {
        ply: 1,
        moveNumber: 1,
        color: appliedBlackMove.color,
        san: appliedBlackMove.san,
        uci: appliedBlackMove.uci,
        from: appliedBlackMove.from,
        to: appliedBlackMove.to,
        piece: appliedBlackMove.piece,
        fenBefore: initial960Fen,
        fenAfter: appliedBlackMove.fenAfter,
        engineFenAfter: appliedBlackMove.shredderFenAfter,
        castlingRights960: appliedBlackMove.castlingRightsAfter,
      },
    ],
  });

  const restored = sanitizeSavedActiveMatch(match960);
  assert.ok(
    restored,
    'Chess960 active match where O-O is the only legal move escaping stalemate must not be falsely rejected as game-over'
  );
  assert.equal(restored?.variant, 'chess960');
  assert.equal(restored?.moves.length, 1);

  // If White has NO Chess960 castling rights, then the position is genuinely stalemate and must be rejected
  const trulyStalemated960 = sanitizeSavedActiveMatch({
    ...match960,
    initialChess960Rights: { wK: null, wQ: null, bK: null, bQ: null },
    moves: [
      {
        ...match960.moves[0],
        castlingRights960: { wK: null, wQ: null, bK: null, bQ: null },
      },
    ],
  });
  assert.equal(
    trulyStalemated960,
    null,
    'Chess960 position that is genuinely stalemate without castling rights must be rejected'
  );
});

test('P3 — sanitizeSavedActiveMatch enforces sequential ply, FEN chain continuity, turn color, and legal move replay', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const afterE4Fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const afterE5Fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

  const twoMoveMatch = createSampleActiveMatch({
    initialFen: startFen,
    moves: [
      {
        ply: 1,
        moveNumber: 1,
        color: 'w',
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        piece: 'p',
        fenBefore: startFen,
        fenAfter: afterE4Fen,
      },
      {
        ply: 2,
        moveNumber: 1,
        color: 'b',
        san: 'e5',
        uci: 'e7e5',
        from: 'e7',
        to: 'e5',
        piece: 'p',
        fenBefore: afterE4Fen,
        fenAfter: afterE5Fen,
      },
    ],
  });

  assert.ok(sanitizeSavedActiveMatch(twoMoveMatch));

  // 1. Non-sequential ply must be rejected
  assert.equal(
    sanitizeSavedActiveMatch({
      ...twoMoveMatch,
      moves: [twoMoveMatch.moves[0], { ...twoMoveMatch.moves[1], ply: 4 }],
    }),
    null,
    'Move list with non-sequential ply must be rejected'
  );

  // 2. Broken moves[0].fenBefore !== initialFen must be rejected
  assert.equal(
    sanitizeSavedActiveMatch({
      ...twoMoveMatch,
      moves: [
        {
          ...twoMoveMatch.moves[0],
          fenBefore: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1',
        },
        twoMoveMatch.moves[1],
      ],
    }),
    null,
    'Move list where moves[0].fenBefore does not match initialFen must be rejected'
  );

  // 3. Broken chain moves[1].fenBefore !== moves[0].fenAfter must be rejected
  assert.equal(
    sanitizeSavedActiveMatch({
      ...twoMoveMatch,
      moves: [
        twoMoveMatch.moves[0],
        {
          ...twoMoveMatch.moves[1],
          fenBefore: startFen,
        },
      ],
    }),
    null,
    'Move list where moves[1].fenBefore !== moves[0].fenAfter must be rejected'
  );

  // 4. Mismatched turn color must be rejected
  assert.equal(
    sanitizeSavedActiveMatch({
      ...twoMoveMatch,
      moves: [
        twoMoveMatch.moves[0],
        {
          ...twoMoveMatch.moves[1],
          color: 'w',
        },
      ],
    }),
    null,
    'Move list where move.color does not match active turn in fenBefore must be rejected'
  );

  // 5. Illegal move or tampered fenAfter must be rejected
  assert.equal(
    sanitizeSavedActiveMatch({
      ...twoMoveMatch,
      moves: [
        twoMoveMatch.moves[0],
        {
          ...twoMoveMatch.moves[1],
          from: 'e7',
          to: 'e4',
          uci: 'e7e4',
        },
      ],
    }),
    null,
    'Move list containing an illegal move must be rejected'
  );
});

test('P2 — computeLiveClockSnapshot calculates exact remaining clock time after elapsed thinking time', () => {
  const startMs = 1_736_000_000_000;
  // 10+0 match (600s each), White thinking for 42 seconds without making a move yet
  const clockState = createClockState(600, 'w', startMs);
  const liveSnap = computeLiveClockSnapshot(clockState, startMs + 42_000);

  assert.equal(
    liveSnap.whiteClock,
    558,
    'Live clock snapshot must reflect elapsed thinking time (600 - 42 = 558s), not initial 600s'
  );
  assert.equal(liveSnap.blackClock, 600);
  assert.deepEqual(computeLiveClockSnapshot(null, startMs + 42_000), {
    whiteClock: null,
    blackClock: null,
  });
});
