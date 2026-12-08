import { Chess } from 'chess.js';
import type { OpeningInfo } from '../types/chess';
import { getPartitionedStorageKey, type SavedMatch, type StorageLike } from '../types/preferences';
import { ECO_OPENINGS, MAX_OPENING_PLIES } from './openings';

export const OPENING_BOOK_STORAGE_KEY = 'crownline_chess_opening_book_v1';

export type OpeningFamilyId =
  | 'e4_open'
  | 'sicilian'
  | 'e4_semi'
  | 'd4_closed'
  | 'indian'
  | 'flank';

export const OPENING_FAMILIES: readonly OpeningFamilyId[] = [
  'e4_open',
  'sicilian',
  'e4_semi',
  'd4_closed',
  'indian',
  'flank',
];

export interface OpeningBookEntry {
  id: string;
  eco: string;
  name: string;
  family: OpeningFamilyId;
  moves: string[];
  allMoveOrders: string[][];
  pgn: string;
  fen: string;
  stepFens: string[];
  plyCount: number;
}

export interface OpeningBookContinuation {
  san: string;
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  primaryEco: string;
  primaryName: string;
  variationCount: number;
  resultingMoves: string[];
}

export interface PersistedOpeningUnlock {
  id: string;
  unlockedAt: string;
  timesEncountered: number;
}

export interface PlayerOpeningBookItem {
  entry: OpeningBookEntry;
  unlocked: boolean;
  timesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePct: number | null;
  lastPlayedDate: string | null;
}

export interface PlayerOpeningBookSummary {
  items: PlayerOpeningBookItem[];
  totalOpenings: number;
  unlockedCount: number;
  lockedCount: number;
  completionPct: number;
  mostPlayed: PlayerOpeningBookItem | null;
  familyCounts: Record<OpeningFamilyId, { total: number; unlocked: number }>;
}

export function formatSanMovesToPgn(moves: readonly string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    const moveNum = Math.floor(i / 2) + 1;
    const whiteMove = moves[i];
    const blackMove = moves[i + 1];
    if (blackMove) {
      parts.push(`${moveNum}. ${whiteMove} ${blackMove}`);
    } else {
      parts.push(`${moveNum}. ${whiteMove}`);
    }
  }
  return parts.join(' ');
}

function classifyOpeningFamily(opening: OpeningInfo): OpeningFamilyId {
  const first = opening.moves[0];
  const second = opening.moves[1];
  if (first === 'e4') {
    if (!second || second === 'e5') return 'e4_open';
    if (second === 'c5') return 'sicilian';
    return 'e4_semi';
  }
  if (first === 'd4') {
    if (second === 'Nf6') {
      const nameLower = opening.name.toLowerCase();
      if (
        nameLower.includes('indian') ||
        nameLower.includes('grünfeld') ||
        nameLower.includes('grunfeld') ||
        nameLower.includes('benoni') ||
        nameLower.includes('benko') ||
        nameLower.includes('catalan')
      ) {
        return 'indian';
      }
      if (opening.eco.startsWith('E') || opening.eco >= 'A56') {
        if (!nameLower.includes('london') && !nameLower.includes('trompowsky')) {
          return 'indian';
        }
      }
    }
    return 'd4_closed';
  }
  return 'flank';
}

function slugifyOpeningId(eco: string, name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${eco.toLowerCase()}-${slug}`;
}

function computeStepFens(moves: readonly string[]): { fen: string; stepFens: string[] } {
  const game = new Chess();
  const stepFens: string[] = [game.fen()];
  for (const san of moves) {
    try {
      game.move(san);
      stepFens.push(game.fen());
    } catch {
      stepFens.push(game.fen());
    }
  }
  return {
    fen: stepFens[stepFens.length - 1],
    stepFens,
  };
}

function buildCanonicalOpeningCatalog(): OpeningBookEntry[] {
  const byCanonicalKey = new Map<string, OpeningBookEntry>();

  for (const item of ECO_OPENINGS) {
    const key = item.name.trim().toLowerCase();
    const existing = byCanonicalKey.get(key);
    if (existing) {
      existing.allMoveOrders.push([...item.moves]);
      continue;
    }

    const moves = [...item.moves];
    const { fen, stepFens } = computeStepFens(moves);
    byCanonicalKey.set(key, {
      id: slugifyOpeningId(item.eco, item.name),
      eco: item.eco,
      name: item.name,
      family: classifyOpeningFamily(item),
      moves,
      allMoveOrders: [moves],
      pgn: formatSanMovesToPgn(moves),
      fen,
      stepFens,
      plyCount: moves.length,
    });
  }

  return Array.from(byCanonicalKey.values());
}

export const OPENING_BOOK_CATALOG: readonly OpeningBookEntry[] = buildCanonicalOpeningCatalog();

const OPENING_BY_ID = new Map<string, OpeningBookEntry>(
  OPENING_BOOK_CATALOG.map((entry) => [entry.id, entry])
);

export function getOpeningBookEntryById(id: string): OpeningBookEntry | null {
  return OPENING_BY_ID.get(id) ?? null;
}

function isMovePrefixMatch(candidateMoves: readonly string[], playedMoves: readonly string[]): boolean {
  if (candidateMoves.length === 0 || candidateMoves.length > playedMoves.length) return false;
  for (let i = 0; i < candidateMoves.length; i++) {
    if (candidateMoves[i] !== playedMoves[i]) return false;
  }
  return true;
}

/**
 * Returns all canonical Opening Book entries whose move sequence was reached
 * along `sanMoves`, ordered from shallowest to deepest ply count.
 */
export function detectMatchedOpeningBookEntries(sanMoves: readonly string[]): OpeningBookEntry[] {
  if (sanMoves.length === 0) return [];
  const capped =
    sanMoves.length > MAX_OPENING_PLIES ? sanMoves.slice(0, MAX_OPENING_PLIES) : sanMoves;

  const matched: { entry: OpeningBookEntry; matchedLen: number }[] = [];

  for (const entry of OPENING_BOOK_CATALOG) {
    let bestLen = 0;
    for (const order of entry.allMoveOrders) {
      if (isMovePrefixMatch(order, capped) && order.length > bestLen) {
        bestLen = order.length;
      }
    }
    if (bestLen > 0) {
      matched.push({ entry, matchedLen: bestLen });
    }
  }

  matched.sort((a, b) => a.matchedLen - b.matchedLen || a.entry.eco.localeCompare(b.entry.eco));
  return matched.map((m) => m.entry);
}

/**
 * Extracts up to `MAX_OPENING_PLIES` SAN move tokens from a PGN string without
 * requiring a full PGN parser pass.
 */
export function extractOpeningSanMovesFromPgn(pgn: string): string[] {
  if (!pgn || typeof pgn !== 'string') return [];

  // Strip PGN tag headers [Event "..."] and comments {...} or ;...
  const withoutHeaders = pgn
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ');

  const rawTokens = withoutHeaders.trim().split(/\s+/);
  const sanMoves: string[] = [];

  for (const raw of rawTokens) {
    if (!raw) continue;
    if (raw === '1-0' || raw === '0-1' || raw === '1/2-1/2' || raw === '*') break;
    // Strip leading move numbers such as "1." or "1..." or "12.e4"
    const cleaned = raw.replace(/^\d+\.(\.\.)?/, '').trim();
    if (!cleaned) continue;
    if (cleaned === '1-0' || cleaned === '0-1' || cleaned === '1/2-1/2' || cleaned === '*') break;
    sanMoves.push(cleaned);
    if (sanMoves.length >= MAX_OPENING_PLIES) break;
  }

  return sanMoves;
}

/**
 * Returns Chess.com-style next book move continuations from the current move prefix.
 */
export function getBookContinuations(sanMoves: readonly string[]): OpeningBookContinuation[] {
  if (sanMoves.length >= MAX_OPENING_PLIES) return [];

  const plyIndex = sanMoves.length;
  const byNextMove = new Map<
    string,
    {
      san: string;
      primaryEco: string;
      primaryName: string;
      primaryDepth: number;
      variationCount: number;
    }
  >();

  for (const entry of OPENING_BOOK_CATALOG) {
    for (const order of entry.allMoveOrders) {
      if (order.length <= plyIndex) continue;
      let prefixMatches = true;
      for (let i = 0; i < plyIndex; i++) {
        if (order[i] !== sanMoves[i]) {
          prefixMatches = false;
          break;
        }
      }
      if (!prefixMatches) continue;

      const nextSan = order[plyIndex];
      const existing = byNextMove.get(nextSan);
      if (!existing) {
        byNextMove.set(nextSan, {
          san: nextSan,
          primaryEco: entry.eco,
          primaryName: entry.name,
          primaryDepth: order.length,
          variationCount: 1,
        });
      } else {
        existing.variationCount += 1;
        // Prefer the most direct opening name that defines this move
        if (order.length < existing.primaryDepth) {
          existing.primaryEco = entry.eco;
          existing.primaryName = entry.name;
          existing.primaryDepth = order.length;
        }
      }
    }
  }

  const moveNumber = Math.floor(plyIndex / 2) + 1;
  const color: 'w' | 'b' = plyIndex % 2 === 0 ? 'w' : 'b';

  return Array.from(byNextMove.values())
    .sort((a, b) => b.variationCount - a.variationCount || a.primaryEco.localeCompare(b.primaryEco))
    .map((item) => ({
      san: item.san,
      ply: plyIndex + 1,
      moveNumber,
      color,
      primaryEco: item.primaryEco,
      primaryName: item.primaryName,
      variationCount: item.variationCount,
      resultingMoves: [...sanMoves, item.san],
    }));
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function loadUnlockedOpeningBookMap(
  storage?: StorageLike | null,
  uid?: string | null
): Record<string, PersistedOpeningUnlock> {
  const store = resolveStorage(storage);
  if (!store) return {};
  const key = getPartitionedStorageKey(OPENING_BOOK_STORAGE_KEY, uid);
  try {
    const raw = store.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};

    const result: Record<string, PersistedOpeningUnlock> = {};
    for (const [entryId, value] of Object.entries(parsed)) {
      if (!OPENING_BY_ID.has(entryId) || !isRecord(value)) continue;
      const unlockedAt =
        typeof value.unlockedAt === 'string' && value.unlockedAt.trim().length > 0
          ? value.unlockedAt.trim().slice(0, 40)
          : new Date().toISOString();
      const timesEncountered =
        typeof value.timesEncountered === 'number' &&
        Number.isFinite(value.timesEncountered) &&
        value.timesEncountered > 0
          ? Math.floor(value.timesEncountered)
          : 1;
      result[entryId] = {
        id: entryId,
        unlockedAt,
        timesEncountered,
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function saveUnlockedOpeningBookMap(
  map: Record<string, PersistedOpeningUnlock>,
  storage?: StorageLike | null,
  uid?: string | null
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  const key = getPartitionedStorageKey(OPENING_BOOK_STORAGE_KEY, uid);
  try {
    store.setItem(key, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

/**
 * Records any matched openings from `sanMoves` into UID-partitioned LocalStorage.
 * Returns the updated map and any openings that were unlocked for the very first time.
 */
export function recordUnlockedOpeningsFromMoves(
  sanMoves: readonly string[],
  storage?: StorageLike | null,
  uid?: string | null
): {
  map: Record<string, PersistedOpeningUnlock>;
  newlyUnlocked: OpeningBookEntry[];
} {
  const current = loadUnlockedOpeningBookMap(storage, uid);
  const matched = detectMatchedOpeningBookEntries(sanMoves);
  if (matched.length === 0) {
    return { map: current, newlyUnlocked: [] };
  }

  const nowIso = new Date().toISOString();
  const next: Record<string, PersistedOpeningUnlock> = { ...current };
  const newlyUnlocked: OpeningBookEntry[] = [];

  for (let i = 0; i < matched.length; i++) {
    const entry = matched[i];
    const isDeepest = i === matched.length - 1;
    const existing = next[entry.id];
    if (!existing) {
      next[entry.id] = {
        id: entry.id,
        unlockedAt: nowIso,
        timesEncountered: 1,
      };
      newlyUnlocked.push(entry);
    } else if (isDeepest) {
      next[entry.id] = {
        ...existing,
        timesEncountered: existing.timesEncountered + 1,
      };
    }
  }

  saveUnlockedOpeningBookMap(next, storage, uid);
  return { map: next, newlyUnlocked };
}

function getMatchOutcomeForUser(match: SavedMatch): 'win' | 'draw' | 'loss' {
  if (match.result === '1/2-1/2') return 'draw';
  const side = match.userSide === 'b' ? 'b' : 'w';
  if (side === 'w') {
    return match.result === '1-0' ? 'win' : 'loss';
  }
  return match.result === '0-1' ? 'win' : 'loss';
}

function matchEntryBySavedOpeningName(openingName: string): OpeningBookEntry | null {
  const cleaned = openingName.trim();
  if (!cleaned) return null;
  for (const entry of OPENING_BOOK_CATALOG) {
    if (
      cleaned === `${entry.eco} · ${entry.name}` ||
      cleaned === `${entry.eco} ${entry.name}` ||
      cleaned.toLowerCase() === entry.name.toLowerCase()
    ) {
      return entry;
    }
  }
  return null;
}

export function buildPlayerOpeningBookSummary(
  savedMatches: readonly SavedMatch[],
  persistedUnlocks: Record<string, PersistedOpeningUnlock> = {}
): PlayerOpeningBookSummary {
  const statsById = new Map<
    string,
    {
      unlocked: boolean;
      timesPlayed: number;
      wins: number;
      draws: number;
      losses: number;
      lastPlayedDate: string | null;
    }
  >();

  for (const entry of OPENING_BOOK_CATALOG) {
    const persisted = persistedUnlocks[entry.id];
    statsById.set(entry.id, {
      unlocked: Boolean(persisted),
      timesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      lastPlayedDate: persisted ? persisted.unlockedAt : null,
    });
  }

  for (const match of savedMatches) {
    const pgnMoves = extractOpeningSanMovesFromPgn(match.pgn);
    const matchedPrefixes = detectMatchedOpeningBookEntries(pgnMoves);
    const byName = matchEntryBySavedOpeningName(match.openingName);

    // Every prefix reached in the match is unlocked
    for (const prefixEntry of matchedPrefixes) {
      const st = statsById.get(prefixEntry.id);
      if (st) {
        st.unlocked = true;
        if (!st.lastPlayedDate || match.date > st.lastPlayedDate) {
          st.lastPlayedDate = match.date;
        }
      }
    }

    const primaryEntry =
      byName ?? (matchedPrefixes.length > 0 ? matchedPrefixes[matchedPrefixes.length - 1] : null);

    if (primaryEntry) {
      const st = statsById.get(primaryEntry.id);
      if (st) {
        st.unlocked = true;
        st.timesPlayed += 1;
        const outcome = getMatchOutcomeForUser(match);
        if (outcome === 'win') st.wins += 1;
        else if (outcome === 'draw') st.draws += 1;
        else st.losses += 1;
        if (!st.lastPlayedDate || match.date > st.lastPlayedDate) {
          st.lastPlayedDate = match.date;
        }
      }
    }
  }

  const familyCounts: Record<OpeningFamilyId, { total: number; unlocked: number }> = {
    e4_open: { total: 0, unlocked: 0 },
    sicilian: { total: 0, unlocked: 0 },
    e4_semi: { total: 0, unlocked: 0 },
    d4_closed: { total: 0, unlocked: 0 },
    indian: { total: 0, unlocked: 0 },
    flank: { total: 0, unlocked: 0 },
  };

  let unlockedCount = 0;
  let mostPlayed: PlayerOpeningBookItem | null = null;

  const items: PlayerOpeningBookItem[] = OPENING_BOOK_CATALOG.map((entry) => {
    const st = statsById.get(entry.id)!;
    const persisted = persistedUnlocks[entry.id];
    const effectiveTimesPlayed =
      st.timesPlayed > 0
        ? st.timesPlayed
        : persisted
          ? Math.max(1, persisted.timesEncountered)
          : 0;

    const totalDecided = st.wins + st.draws + st.losses;
    const winRatePct =
      totalDecided > 0 ? Math.round((st.wins / totalDecided) * 100) : null;

    familyCounts[entry.family].total += 1;
    if (st.unlocked) {
      unlockedCount += 1;
      familyCounts[entry.family].unlocked += 1;
    }

    const item: PlayerOpeningBookItem = {
      entry,
      unlocked: st.unlocked,
      timesPlayed: effectiveTimesPlayed,
      wins: st.wins,
      draws: st.draws,
      losses: st.losses,
      winRatePct,
      lastPlayedDate: st.lastPlayedDate,
    };

    if (
      item.unlocked &&
      item.timesPlayed > 0 &&
      (!mostPlayed ||
        item.timesPlayed > mostPlayed.timesPlayed ||
        (item.timesPlayed === mostPlayed.timesPlayed &&
          item.entry.plyCount > mostPlayed.entry.plyCount))
    ) {
      mostPlayed = item;
    }

    return item;
  });

  const totalOpenings = OPENING_BOOK_CATALOG.length;
  const lockedCount = totalOpenings - unlockedCount;
  const completionPct =
    totalOpenings > 0 ? Math.round((unlockedCount / totalOpenings) * 100) : 0;

  return {
    items,
    totalOpenings,
    unlockedCount,
    lockedCount,
    completionPct,
    mostPlayed,
    familyCounts,
  };
}
