import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type {
  GameMode,
  MatchSettings,
  MatchVariant,
  MoveClassification,
  MoveRecord,
  PlayerSideChoice,
  RandomChessStyle,
} from '../types/chess';
import { getPartitionedStorageKey, type StorageLike } from '../types/preferences';
import {
  applyChess960Move,
  applyChess960SanMove,
  createChess960Position,
  parseShredderFen,
  toShredderFen,
  type Chess960CastlingRights,
} from './chess960';
import {
  applyRuleMove,
  evaluateGameTermination,
  sanitizeFenForRules,
} from './chessLogic';

export const ACTIVE_MATCH_STORAGE_KEY = 'crownline_chess_active_match_v1';

export type SavedActiveMatchMode = 'stockfish' | 'local';

export interface SavedActiveMatch {
  matchId: string;
  savedAt: number;
  mode: SavedActiveMatchMode;
  variant: MatchVariant;
  randomStyle: RandomChessStyle;
  chess960Id: number | null;
  initialChess960Rights: Chess960CastlingRights | null;
  initialFen: string;
  positionLabel: string | null;
  humanColor: Color;
  orientation: Color;
  matchSettings: MatchSettings;
  moves: MoveRecord[];
  whiteClock: number | null;
  blackClock: number | null;
  incrementSeconds: number;
  whiteName: string;
  blackName: string;
}

export interface ActiveMatchEligibilityParams {
  activeMode: GameMode;
  isGameOver: boolean;
  movesCount: number;
}

/**
 * Only offline playable matches (Human vs Human `'local'` or Challenge Stockfish `'stockfish'`)
 * that have at least one move played and are not finished are eligible to be saved & resumed.
 */
export function isEligibleForActiveMatchSave({
  activeMode,
  isGameOver,
  movesCount,
}: ActiveMatchEligibilityParams): boolean {
  if (activeMode !== 'stockfish' && activeMode !== 'local') return false;
  if (isGameOver) return false;
  if (!Number.isFinite(movesCount) || movesCount <= 0) return false;
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

const VALID_VARIANTS = new Set<MatchVariant>(['standard', 'custom', 'random', 'chess960']);
const VALID_RANDOM_STYLES = new Set<RandomChessStyle>(['all', 'standard']);
const VALID_PLAYER_SIDES = new Set<PlayerSideChoice>(['w', 'b', 'random']);
const VALID_PIECES = new Set<PieceSymbol>(['p', 'n', 'b', 'r', 'q', 'k']);
const VALID_CLASSIFICATIONS = new Set<MoveClassification>([
  'book',
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
]);

function isValidSquare(val: unknown): val is Square {
  return typeof val === 'string' && /^[a-h][1-8]$/.test(val);
}

function isValidFen(fen: unknown): fen is string {
  if (typeof fen !== 'string' || fen.trim().length === 0 || fen.length > 160) return false;
  try {
    new Chess(fen.trim());
    return true;
  } catch {
    return false;
  }
}

function sanitizeChess960Rights(raw: unknown): Chess960CastlingRights | null {
  if (!isRecord(raw)) return null;
  const readFile = (val: unknown): number | null => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 7) return val;
    return null;
  };
  return {
    wK: readFile(raw.wK),
    wQ: readFile(raw.wQ),
    bK: readFile(raw.bK),
    bQ: readFile(raw.bQ),
  };
}

function castlingRightsEqual(
  a: Chess960CastlingRights,
  b: Chess960CastlingRights
): boolean {
  return a.wK === b.wK && a.wQ === b.wQ && a.bK === b.bK && a.bQ === b.bQ;
}

function sanitizeMoveRecord(raw: unknown, expectedPly: number): MoveRecord | null {
  if (!isRecord(raw)) return null;
  const color: Color | null = raw.color === 'w' || raw.color === 'b' ? raw.color : null;
  if (!color) return null;
  const san = typeof raw.san === 'string' ? raw.san.trim().slice(0, 20) : '';
  const uci = typeof raw.uci === 'string' ? raw.uci.trim().slice(0, 12) : '';
  if (!san || !uci) return null;
  if (!isValidSquare(raw.from) || !isValidSquare(raw.to)) return null;
  if (typeof raw.piece !== 'string' || !VALID_PIECES.has(raw.piece as PieceSymbol)) return null;
  if (!isValidFen(raw.fenBefore) || !isValidFen(raw.fenAfter)) return null;

  if (raw.ply !== undefined) {
    if (typeof raw.ply !== 'number' || !Number.isInteger(raw.ply) || raw.ply !== expectedPly) {
      return null;
    }
  }
  const ply = expectedPly;
  const moveNumber =
    typeof raw.moveNumber === 'number' && Number.isInteger(raw.moveNumber) && raw.moveNumber > 0
      ? raw.moveNumber
      : Math.ceil(ply / 2);

  const record: MoveRecord = {
    ply,
    moveNumber,
    color,
    san,
    uci,
    from: raw.from,
    to: raw.to,
    piece: raw.piece as PieceSymbol,
    fenBefore: raw.fenBefore.trim(),
    fenAfter: raw.fenAfter.trim(),
  };

  if (typeof raw.captured === 'string' && VALID_PIECES.has(raw.captured as PieceSymbol)) {
    record.captured = raw.captured as PieceSymbol;
  }
  if (typeof raw.promotion === 'string' && VALID_PIECES.has(raw.promotion as PieceSymbol)) {
    record.promotion = raw.promotion as PieceSymbol;
  }
  if (
    typeof raw.engineFenAfter === 'string' &&
    (isValidFen(raw.engineFenAfter) || parseShredderFen(raw.engineFenAfter).ok)
  ) {
    record.engineFenAfter = raw.engineFenAfter.trim();
  }
  const castlingRights960 = sanitizeChess960Rights(raw.castlingRights960);
  if (castlingRights960) {
    record.castlingRights960 = castlingRights960;
  }
  if (isRecord(raw.evalAfter)) {
    const t = raw.evalAfter.type;
    const v = raw.evalAfter.value;
    if ((t === 'cp' || t === 'mate') && typeof v === 'number' && Number.isFinite(v)) {
      record.evalAfter = { type: t, value: v };
    }
  }
  if (typeof raw.bestMoveBefore === 'string' && raw.bestMoveBefore.trim().length > 0) {
    record.bestMoveBefore = raw.bestMoveBefore.trim().slice(0, 12);
  }
  if (
    typeof raw.classification === 'string' &&
    VALID_CLASSIFICATIONS.has(raw.classification as MoveClassification)
  ) {
    record.classification = raw.classification as MoveClassification;
  }
  if (typeof raw.accuracy === 'number' && Number.isFinite(raw.accuracy)) {
    record.accuracy = Math.max(0, Math.min(100, raw.accuracy));
  }

  return record;
}

export function sanitizeSavedActiveMatch(raw: unknown): SavedActiveMatch | null {
  if (!isRecord(raw)) return null;

  const mode = raw.mode === 'stockfish' || raw.mode === 'local' ? raw.mode : null;
  if (!mode) return null;

  if (!isValidFen(raw.initialFen)) return null;
  const rawInitialFen = raw.initialFen.trim();

  if (!Array.isArray(raw.moves) || raw.moves.length === 0 || raw.moves.length > 600) {
    return null;
  }

  const variant: MatchVariant =
    typeof raw.variant === 'string' && VALID_VARIANTS.has(raw.variant as MatchVariant)
      ? (raw.variant as MatchVariant)
      : 'standard';

  const randomStyle: RandomChessStyle =
    typeof raw.randomStyle === 'string' && VALID_RANDOM_STYLES.has(raw.randomStyle as RandomChessStyle)
      ? (raw.randomStyle as RandomChessStyle)
      : 'all';

  const chess960Id =
    typeof raw.chess960Id === 'number' &&
    Number.isInteger(raw.chess960Id) &&
    raw.chess960Id >= 0 &&
    raw.chess960Id <= 959
      ? raw.chess960Id
      : null;

  const parsedInitialChess960Rights = sanitizeChess960Rights(raw.initialChess960Rights);
  const shredderInitial = parseShredderFen(rawInitialFen);
  const initialChess960Rights: Chess960CastlingRights | null =
    variant === 'chess960'
      ? parsedInitialChess960Rights ??
        (chess960Id !== null
          ? createChess960Position(chess960Id).castlingRights
          : shredderInitial.ok
            ? shredderInitial.castlingRights
            : {
                wK: null,
                wQ: null,
                bK: null,
                bQ: null,
              })
      : parsedInitialChess960Rights;

  const allowCastling = variant === 'standard';
  const initialFen = sanitizeFenForRules(rawInitialFen, { allowCastling });

  const moves: MoveRecord[] = [];
  let curFen = initialFen;
  let curRights: Chess960CastlingRights | null =
    variant === 'chess960' ? initialChess960Rights : null;

  for (let i = 0; i < raw.moves.length; i++) {
    const sanitizedMove = sanitizeMoveRecord(raw.moves[i], i + 1);
    if (!sanitizedMove) return null;

    const normalizedBefore = sanitizeFenForRules(sanitizedMove.fenBefore, { allowCastling });
    const normalizedAfter = sanitizeFenForRules(sanitizedMove.fenAfter, { allowCastling });
    if (normalizedBefore !== curFen) {
      return null;
    }

    const expectedTurn: Color = curFen.split(' ')[1] === 'b' ? 'b' : 'w';
    if (sanitizedMove.color !== expectedTurn) {
      return null;
    }

    if (variant === 'chess960' && curRights) {
      const isCastleSan = /^O-O(-O)?[+#]?$/.test(sanitizedMove.san);
      const applied960 = isCastleSan
        ? applyChess960SanMove(curFen, curRights, sanitizedMove.san)
        : applyChess960Move(
            curFen,
            curRights,
            sanitizedMove.from,
            sanitizedMove.to,
            sanitizedMove.promotion
          );
      if (!applied960) return null;
      if (
        applied960.color !== sanitizedMove.color ||
        applied960.from !== sanitizedMove.from ||
        applied960.to !== sanitizedMove.to ||
        applied960.piece !== sanitizedMove.piece ||
        applied960.san !== sanitizedMove.san ||
        applied960.uci !== sanitizedMove.uci
      ) {
        return null;
      }
      if (normalizedAfter !== sanitizeFenForRules(applied960.fenAfter, { allowCastling: false })) {
        return null;
      }
      if (
        sanitizedMove.castlingRights960 &&
        !castlingRightsEqual(sanitizedMove.castlingRights960, applied960.castlingRightsAfter)
      ) {
        return null;
      }
      sanitizedMove.fenBefore = curFen;
      sanitizedMove.fenAfter = applied960.fenAfter;
      sanitizedMove.castlingRights960 = applied960.castlingRightsAfter;
      sanitizedMove.engineFenAfter = applied960.shredderFenAfter;
      curFen = applied960.fenAfter;
      curRights = applied960.castlingRightsAfter;
    } else {
      const applied = applyRuleMove({
        initialFen,
        moves,
        from: sanitizedMove.from,
        to: sanitizedMove.to,
        promotion: sanitizedMove.promotion,
        allowCastling,
      });
      if (!applied) return null;
      if (
        applied.color !== sanitizedMove.color ||
        applied.from !== sanitizedMove.from ||
        applied.to !== sanitizedMove.to ||
        applied.piece !== sanitizedMove.piece ||
        applied.san !== sanitizedMove.san ||
        applied.uci !== sanitizedMove.uci
      ) {
        return null;
      }
      if (normalizedAfter !== applied.fenAfter) {
        return null;
      }
      sanitizedMove.fenBefore = curFen;
      sanitizedMove.fenAfter = applied.fenAfter;
      curFen = applied.fenAfter;
    }

    moves.push(sanitizedMove);
  }

  const initialEngineFen =
    variant === 'chess960' && initialChess960Rights
      ? toShredderFen(initialFen, initialChess960Rights)
      : initialFen;
  const termination = evaluateGameTermination({
    fen: curFen,
    initialFen,
    initialEngineFen,
    moves,
    allowCastling,
    chess960Rights: variant === 'chess960' ? curRights : null,
    timeoutLoser: null,
    resignedBy: null,
    agreedDraw: false,
  });
  if (termination.isOver) {
    return null;
  }

  const matchId =
    typeof raw.matchId === 'string' && raw.matchId.trim().length > 0
      ? raw.matchId.trim().slice(0, 80)
      : `active-${Date.now()}`;

  const savedAt =
    typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) && raw.savedAt > 0
      ? Math.floor(raw.savedAt)
      : Date.now();

  const positionLabel =
    typeof raw.positionLabel === 'string' && raw.positionLabel.trim().length > 0
      ? raw.positionLabel.trim().slice(0, 120)
      : null;

  const humanColor: Color = raw.humanColor === 'b' ? 'b' : 'w';
  const orientation: Color = raw.orientation === 'b' ? 'b' : 'w';

  const rawSettings = isRecord(raw.matchSettings) ? raw.matchSettings : {};
  const playerSide: PlayerSideChoice =
    typeof rawSettings.playerSide === 'string' &&
    VALID_PLAYER_SIDES.has(rawSettings.playerSide as PlayerSideChoice)
      ? (rawSettings.playerSide as PlayerSideChoice)
      : humanColor;
  const stockfishLevelId =
    typeof rawSettings.stockfishLevelId === 'string' && rawSettings.stockfishLevelId.trim().length > 0
      ? rawSettings.stockfishLevelId.trim().slice(0, 32)
      : 'club';
  const timeControlId =
    typeof rawSettings.timeControlId === 'string' && rawSettings.timeControlId.trim().length > 0
      ? rawSettings.timeControlId.trim().slice(0, 32)
      : '10+0';

  const matchSettings: MatchSettings = {
    mode,
    playerSide,
    stockfishLevelId,
    timeControlId,
    variant,
    randomStyle,
    chess960Id,
    customFen:
      typeof rawSettings.customFen === 'string' && isValidFen(rawSettings.customFen)
        ? rawSettings.customFen.trim()
        : undefined,
  };

  const readClock = (val: unknown): number | null => {
    if (val === null || val === undefined) return null;
    if (typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 86400) {
      return Math.ceil(val);
    }
    return null;
  };

  const whiteClock = readClock(raw.whiteClock);
  const blackClock = readClock(raw.blackClock);
  const hasBothClocks = whiteClock !== null && blackClock !== null;

  const incrementSeconds =
    typeof raw.incrementSeconds === 'number' &&
    Number.isFinite(raw.incrementSeconds) &&
    raw.incrementSeconds >= 0 &&
    raw.incrementSeconds <= 300
      ? Math.floor(raw.incrementSeconds)
      : 0;

  const whiteName =
    typeof raw.whiteName === 'string' && raw.whiteName.trim().length > 0
      ? raw.whiteName.trim().slice(0, 60)
      : 'White';
  const blackName =
    typeof raw.blackName === 'string' && raw.blackName.trim().length > 0
      ? raw.blackName.trim().slice(0, 60)
      : 'Black';

  return {
    matchId,
    savedAt,
    mode,
    variant,
    randomStyle,
    chess960Id,
    initialChess960Rights,
    initialFen,
    positionLabel,
    humanColor,
    orientation,
    matchSettings,
    moves,
    whiteClock: hasBothClocks ? whiteClock : null,
    blackClock: hasBothClocks ? blackClock : null,
    incrementSeconds: hasBothClocks ? incrementSeconds : 0,
    whiteName,
    blackName,
  };
}

export function saveActiveMatch(
  match: SavedActiveMatch,
  storage?: StorageLike | null,
  uid?: string | null
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  const sanitized = sanitizeSavedActiveMatch(match);
  if (!sanitized) return false;
  const key = getPartitionedStorageKey(ACTIVE_MATCH_STORAGE_KEY, uid);
  try {
    store.setItem(key, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveMatch(
  storage?: StorageLike | null,
  uid?: string | null
): SavedActiveMatch | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  const key = getPartitionedStorageKey(ACTIVE_MATCH_STORAGE_KEY, uid);
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSavedActiveMatch(parsed);
  } catch {
    return null;
  }
}

export function clearActiveMatch(
  storage?: Pick<Storage, 'removeItem'> | null,
  uid?: string | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;
  if (!store) return;
  const key = getPartitionedStorageKey(ACTIVE_MATCH_STORAGE_KEY, uid);
  try {
    store.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}
