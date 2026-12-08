import assert from 'node:assert/strict';
import test from 'node:test';
import type { SavedMatch, StorageLike } from '../types/preferences';
import {
  buildPlayerOpeningBookSummary,
  detectMatchedOpeningBookEntries,
  extractOpeningSanMovesFromPgn,
  formatSanMovesToPgn,
  getBookContinuations,
  loadUnlockedOpeningBookMap,
  OPENING_BOOK_CATALOG,
  OPENING_FAMILIES,
  recordUnlockedOpeningsFromMoves,
} from './openingBook';

function createMemoryStorage(): StorageLike {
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

test('OPENING_BOOK_CATALOG has unique IDs, valid stepFens, and covers all families', () => {
  assert.ok(OPENING_BOOK_CATALOG.length >= 50);
  const seenIds = new Set<string>();
  const seenFamilies = new Set<string>();

  for (const entry of OPENING_BOOK_CATALOG) {
    assert.ok(!seenIds.has(entry.id), `Duplicate opening book ID: ${entry.id}`);
    seenIds.add(entry.id);
    seenFamilies.add(entry.family);
    assert.equal(entry.stepFens.length, entry.moves.length + 1);
    assert.equal(entry.fen, entry.stepFens[entry.stepFens.length - 1]);
    assert.ok(entry.pgn.length > 0);
  }

  for (const fam of OPENING_FAMILIES) {
    assert.ok(seenFamilies.has(fam), `Expected family ${fam} to be represented`);
  }
});

test('detectMatchedOpeningBookEntries matches entire opening prefix tree and transpositions', () => {
  const friedLiverLine = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'];
  const matched = detectMatchedOpeningBookEntries(friedLiverLine);
  const matchedNames = matched.map((e) => e.name);

  assert.ok(matchedNames.includes("King's Pawn Opening"));
  assert.ok(matchedNames.includes("King's Pawn Game"));
  assert.ok(matchedNames.includes('Italian Game'));
  assert.ok(matchedNames.includes('Italian Game: Two Knights Defense'));
  assert.equal(matched[matched.length - 1]?.name, 'Italian Game: Fried Liver Attack');

  // Transposition support for London System move orders
  const london1 = detectMatchedOpeningBookEntries(['d4', 'd5', 'Bf4']);
  const london2 = detectMatchedOpeningBookEntries(['d4', 'Nf6', 'Bf4']);
  const london3 = detectMatchedOpeningBookEntries(['d4', 'd5', 'Nf3', 'Nf6', 'Bf4']);
  assert.equal(london1[london1.length - 1]?.name, 'London System');
  assert.equal(london2[london2.length - 1]?.name, 'London System');
  assert.equal(london3[london3.length - 1]?.name, 'London System');
  assert.equal(london1[london1.length - 1]?.id, london2[london2.length - 1]?.id);
});

test('getBookContinuations returns Chess.com-style next book moves and variation counts', () => {
  const rootMoves = getBookContinuations([]);
  assert.ok(rootMoves.length >= 5);
  const rootSans = rootMoves.map((c) => c.san);
  assert.ok(rootSans.includes('e4'));
  assert.ok(rootSans.includes('d4'));
  assert.ok(rootSans.includes('c4'));
  assert.ok(rootSans.includes('Nf3'));

  const afterE4 = getBookContinuations(['e4']);
  const blackReplies = afterE4.map((c) => c.san);
  assert.ok(blackReplies.includes('c5'));
  assert.ok(blackReplies.includes('e5'));
  assert.ok(blackReplies.includes('e6'));
  assert.ok(blackReplies.includes('c6'));
});

test('extractOpeningSanMovesFromPgn parses headers, comments, and move numbers cleanly', () => {
  const samplePgn = `[Event "Crownline Match"]
[Site "Local"]
[Result "1-0"]

1. e4 {Best by test} e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 1-0`;

  const moves = extractOpeningSanMovesFromPgn(samplePgn);
  assert.deepEqual(moves, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']);
  assert.equal(
    formatSanMovesToPgn(['e4', 'c5', 'Nf3']),
    '1. e4 c5 2. Nf3'
  );
});

test('recordUnlockedOpeningsFromMoves partitions storage by UID and isolates guest/user accounts', () => {
  const storage = createMemoryStorage();

  const guestRes = recordUnlockedOpeningsFromMoves(['e4', 'c5'], storage, null);
  assert.equal(guestRes.newlyUnlocked.length, 2); // 1. e4 and 1. e4 c5

  // User A starts with empty unlocked map
  const userAMap = loadUnlockedOpeningBookMap(storage, 'uid-alice');
  assert.deepEqual(userAMap, {});

  // User A plays Queen's Gambit
  const aliceRes = recordUnlockedOpeningsFromMoves(['d4', 'd5', 'c4'], storage, 'uid-alice');
  assert.ok(aliceRes.newlyUnlocked.some((e) => e.name === "Queen's Gambit"));

  // Guest does not have Queen's Gambit unlocked
  const guestReloaded = loadUnlockedOpeningBookMap(storage, null);
  assert.ok(!Object.values(guestReloaded).some((u) => u.id.includes('queens-gambit')));
});

test('buildPlayerOpeningBookSummary merges savedMatches W-D-L stats and live persisted unlocks', () => {
  const storage = createMemoryStorage();
  const persisted = recordUnlockedOpeningsFromMoves(
    ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
    storage,
    'uid-player'
  ).map;

  const savedMatches: SavedMatch[] = [
    {
      id: 'm1',
      date: '2026-12-01T10:00:00.000Z',
      whiteName: 'Player',
      blackName: 'Stockfish 1500',
      userSide: 'w',
      result: '1-0',
      reason: 'Checkmate',
      movesCount: 40,
      openingName: 'C50 · Italian Game',
      whiteAccuracy: 88.4,
      blackAccuracy: 79.1,
      whiteGameElo: 1650,
      blackGameElo: 1450,
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0',
    },
    {
      id: 'm2',
      date: '2026-12-02T10:00:00.000Z',
      whiteName: 'Stockfish 1500',
      blackName: 'Player',
      userSide: 'b',
      result: '1-0', // White won, user played Black => loss
      reason: 'Resignation',
      movesCount: 34,
      openingName: 'C50 · Italian Game',
      whiteAccuracy: 90.0,
      blackAccuracy: 74.2,
      whiteGameElo: 1700,
      blackGameElo: 1380,
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 1-0',
    },
  ];

  const summary = buildPlayerOpeningBookSummary(savedMatches, persisted);
  assert.equal(summary.totalOpenings, OPENING_BOOK_CATALOG.length);
  assert.ok(summary.unlockedCount >= 6);
  assert.equal(summary.unlockedCount + summary.lockedCount, summary.totalOpenings);

  const italian = summary.items.find((item) => item.entry.name === 'Italian Game');
  assert.ok(italian);
  assert.equal(italian.unlocked, true);
  assert.equal(italian.timesPlayed, 2);
  assert.equal(italian.wins, 1);
  assert.equal(italian.draws, 0);
  assert.equal(italian.losses, 1);
  assert.equal(italian.winRatePct, 50);

  const najdorf = summary.items.find(
    (item) => item.entry.name === 'Sicilian Defense: Najdorf Variation'
  );
  assert.ok(najdorf);
  assert.equal(najdorf.unlocked, true);
  assert.equal(najdorf.timesPlayed, 1);

  const lockedExample = summary.items.find((item) => item.entry.name === "Bird's Opening");
  assert.ok(lockedExample);
  assert.equal(lockedExample.unlocked, false);
  assert.equal(lockedExample.timesPlayed, 0);
});
