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
