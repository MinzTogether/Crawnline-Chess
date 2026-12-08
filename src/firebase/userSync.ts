import { Timestamp } from 'firebase/firestore';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILE,
  MAX_AVATAR_DATA_URL_LENGTH,
  MAX_SAVED_MATCHES,
  sanitizePreferences,
  sanitizeProfile,
  sanitizeSavedMatches,
  type AppPreferences,
  type SavedMatch,
  type UserProfile,
} from '../types/preferences';

export const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const VALID_HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const USER_ACCOUNT_KEYS = [
  'uid',
  'displayName',
  'title',
  'avatarColor',
  'avatarImage',
  'bio',
  'appTheme',
  'appIcon',
  'boardTheme',
  'pieceStyle',
  'language',
  'animationLevel',
  'pieceAnimationType',
  'captureEffect',
  'pieceSpeedMs',
  'uiSpeedMultiplier',
  'pieceArcHeight',
  'impactIntensity',
  'animationEasing',
  'pieceLiftEffect',
  'pieceMoveAnimation',
  'moveTrailEffect',
  'landingRippleEffect',
  'castleRookAnimation',
  'promotionEffect',
  'checkmateAnimation',
  'badgePopAnimation',
  'boardHighlightsAnimation',
  'evalBarAnimation',
  'uiTransitions',
  'uiAnimationLevel',
  'uiTransitionStyle',
  'uiStaggerDelayMs',
  'uiMicroLiftPx',
  'uiPageTransition',
  'uiStaggerAnimation',
  'uiModalAnimation',
  'uiHoverMicroMotion',
  'uiThemeTransition',
  'showCoordinates',
  'showLegalMoves',
  'showEvalBar',
  'showMaterialDifference',
  'muted',
  'soundPack',
  'soundVolume',
  'soundMoveCapture',
  'soundCheckAlerts',
  'soundMatchEvents',
  'soundClockAlerts',
  'soundUiCues',
  'analysisDepth',
  'multiPv',
  'createdAt',
  'updatedAt',
] as const;

export const SAVED_MATCH_KEYS = [
  'uid',
  'id',
  'date',
  'whiteName',
  'blackName',
  'result',
  'reason',
  'openingName',
  'movesCount',
  'pgn',
  'whiteAccuracy',
  'blackAccuracy',
  'whiteGameElo',
  'blackGameElo',
  'userSide',
  'sortOrder',
  'createdAt',
  'updatedAt',
] as const;

export interface FirestoreUserAccountPayload {
  uid: string;
  displayName: string;
  title: string;
  avatarColor: string;
  avatarImage: string;
  bio: string;
  appTheme: string;
  appIcon: string;
  boardTheme: string;
  pieceStyle: string;
  language: 'en' | 'vi' | 'zh-TW' | 'ja';
  animationLevel: 'off' | 'subtle' | 'smooth' | 'expressive';
  pieceAnimationType: 'glide' | 'arc' | 'snap' | 'slam' | 'hop' | 'warp';
  captureEffect: 'ring' | 'shatter' | 'knockback' | 'vaporize' | 'none';
  pieceSpeedMs: number;
  uiSpeedMultiplier: number;
  pieceArcHeight: number;
  impactIntensity: number;
  animationEasing: string;
  pieceLiftEffect: boolean;
  pieceMoveAnimation: boolean;
  moveTrailEffect: boolean;
  landingRippleEffect: boolean;
  castleRookAnimation: boolean;
  promotionEffect: boolean;
  checkmateAnimation: boolean;
  badgePopAnimation: boolean;
  boardHighlightsAnimation: boolean;
  evalBarAnimation: boolean;
  uiTransitions: boolean;
  uiAnimationLevel: 'off' | 'subtle' | 'smooth' | 'expressive';
  uiTransitionStyle: 'slide' | 'scale' | 'fade' | 'pop';
  uiStaggerDelayMs: number;
  uiMicroLiftPx: number;
  uiPageTransition: boolean;
  uiStaggerAnimation: boolean;
  uiModalAnimation: boolean;
  uiHoverMicroMotion: boolean;
  uiThemeTransition: boolean;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showEvalBar: boolean;
  showMaterialDifference: boolean;
  muted: boolean;
  soundPack: string;
  soundVolume: number;
  soundMoveCapture: boolean;
  soundCheckAlerts: boolean;
  soundMatchEvents: boolean;
  soundClockAlerts: boolean;
  soundUiCues: boolean;
  analysisDepth: number;
  multiPv: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface FirestoreSavedMatchPayload {
  uid: string;
  id: string;
  date: string;
  whiteName: string;
  blackName: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  reason: string;
  openingName: string;
  movesCount: number;
  pgn: string;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteGameElo: number;
  blackGameElo: number;
  userSide: 'w' | 'b' | 'both';
  sortOrder: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export function sanitizeFirestoreId(rawId: string, fallbackPrefix = 'item'): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 80);
  if (cleaned.length >= 1 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now()}`;
}

export function isAllowedAvatarImageString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0) return true;
  if (value.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  if (/^https:\/\/lh[0-9]*\.googleusercontent\.com\/[^\s"'<>]+$/i.test(value)) return true;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(value);
}

export function buildUserAccountPayload(
  uid: string,
  profile: UserProfile,
  preferences: AppPreferences,
  createdAt: unknown,
  updatedAt: unknown
): FirestoreUserAccountPayload {
  const safeProf = sanitizeProfile(profile);
  const safePrefs = sanitizePreferences(preferences);
  const rawAvatar =
    typeof profile.avatarImage === 'string' && isAllowedAvatarImageString(profile.avatarImage)
      ? profile.avatarImage
      : safeProf.avatarImage ?? '';

  return {
    uid: uid.trim().slice(0, 128),
    displayName: (safeProf.displayName.trim() || DEFAULT_PROFILE.displayName).slice(0, 40),
    title: (safeProf.title.trim() || DEFAULT_PROFILE.title).slice(0, 32),
    avatarColor: VALID_HEX_COLOR_REGEX.test(safeProf.avatarColor)
      ? safeProf.avatarColor
      : DEFAULT_PROFILE.avatarColor,
    avatarImage: rawAvatar.slice(0, MAX_AVATAR_DATA_URL_LENGTH),
    bio: safeProf.bio.slice(0, 240),
    appTheme: safePrefs.appTheme.slice(0, 40),
    appIcon: safePrefs.appIcon.slice(0, 40),
    boardTheme: safePrefs.boardTheme.slice(0, 40),
    pieceStyle: safePrefs.pieceStyle.slice(0, 40),
    language: safePrefs.language,
    animationLevel: safePrefs.animationLevel,
    pieceAnimationType: safePrefs.pieceAnimationType,
    captureEffect: safePrefs.captureEffect,
    pieceSpeedMs: Math.round(Math.min(420, Math.max(60, safePrefs.pieceSpeedMs))),
    uiSpeedMultiplier: Number(Math.min(1.8, Math.max(0.4, safePrefs.uiSpeedMultiplier)).toFixed(2)),
    pieceArcHeight: Math.round(Math.min(200, Math.max(0, safePrefs.pieceArcHeight))),
    impactIntensity: Math.round(Math.min(200, Math.max(0, safePrefs.impactIntensity))),
    animationEasing: safePrefs.animationEasing.slice(0, 32),
    pieceLiftEffect: Boolean(safePrefs.pieceLiftEffect),
    pieceMoveAnimation: Boolean(safePrefs.pieceMoveAnimation),
    moveTrailEffect: Boolean(safePrefs.moveTrailEffect),
    landingRippleEffect: Boolean(safePrefs.landingRippleEffect),
    castleRookAnimation: Boolean(safePrefs.castleRookAnimation),
    promotionEffect: Boolean(safePrefs.promotionEffect),
    checkmateAnimation: Boolean(safePrefs.checkmateAnimation),
    badgePopAnimation: Boolean(safePrefs.badgePopAnimation),
    boardHighlightsAnimation: Boolean(safePrefs.boardHighlightsAnimation),
    evalBarAnimation: Boolean(safePrefs.evalBarAnimation),
    uiTransitions: Boolean(safePrefs.uiTransitions),
    uiAnimationLevel: safePrefs.uiAnimationLevel,
    uiTransitionStyle: safePrefs.uiTransitionStyle,
    uiStaggerDelayMs: Math.round(Math.min(90, Math.max(0, safePrefs.uiStaggerDelayMs))),
    uiMicroLiftPx: Number(Math.min(6, Math.max(0, safePrefs.uiMicroLiftPx)).toFixed(1)),
    uiPageTransition: Boolean(safePrefs.uiPageTransition),
    uiStaggerAnimation: Boolean(safePrefs.uiStaggerAnimation),
    uiModalAnimation: Boolean(safePrefs.uiModalAnimation),
    uiHoverMicroMotion: Boolean(safePrefs.uiHoverMicroMotion),
    uiThemeTransition: Boolean(safePrefs.uiThemeTransition),
    showCoordinates: Boolean(safePrefs.showCoordinates),
    showLegalMoves: Boolean(safePrefs.showLegalMoves),
    showEvalBar: Boolean(safePrefs.showEvalBar),
    showMaterialDifference: Boolean(safePrefs.showMaterialDifference),
    muted: Boolean(safePrefs.muted),
    soundPack: safePrefs.soundPack.slice(0, 32),
    soundVolume: Math.round(Math.min(100, Math.max(0, safePrefs.soundVolume))),
    soundMoveCapture: Boolean(safePrefs.soundMoveCapture),
    soundCheckAlerts: Boolean(safePrefs.soundCheckAlerts),
    soundMatchEvents: Boolean(safePrefs.soundMatchEvents),
    soundClockAlerts: Boolean(safePrefs.soundClockAlerts),
    soundUiCues: Boolean(safePrefs.soundUiCues),
    analysisDepth: Math.round(Math.min(22, Math.max(8, safePrefs.analysisDepth))),
    multiPv: Math.round(Math.min(3, Math.max(1, safePrefs.multiPv))),
    createdAt,
    updatedAt,
  };
}

export function buildUserAccountUpdatePayload(
  uid: string,
  profile: UserProfile,
  preferences: AppPreferences,
  updatedAt: unknown
): Omit<FirestoreUserAccountPayload, 'uid' | 'createdAt'> {
  const full = buildUserAccountPayload(uid, profile, preferences, null, updatedAt);
  const { uid: _uid, createdAt: _createdAt, ...rest } = full;
  void _uid;
  void _createdAt;
  return rest;
}

export function computeUserAccountSignature(
  profile: UserProfile,
  preferences: AppPreferences
): string {
  const updatePayload = buildUserAccountUpdatePayload('sig', profile, preferences, null);
  const { updatedAt: _updatedAt, ...comparableFields } = updatePayload;
  void _updatedAt;
  return JSON.stringify(comparableFields);
}

export function isFirestoreTimestamp(value: unknown): value is Timestamp {
  return value instanceof Timestamp;
}

export function needsUserAccountSchemaUpgrade(
  data: Record<string, unknown>,
  uid: string,
  options?: { hasPendingWrites?: boolean }
): boolean {
  const dataKeys = Object.keys(data);
  if (dataKeys.length !== USER_ACCOUNT_KEYS.length) {
    return true;
  }
  const requiredSet = new Set<string>(USER_ACCOUNT_KEYS);
  for (const key of dataKeys) {
    if (!requiredSet.has(key)) {
      return true;
    }
  }
  if (typeof data.uid !== 'string' || data.uid !== uid.trim().slice(0, 128)) {
    return true;
  }
  if (
    !(data.createdAt instanceof Timestamp) ||
    !(data.updatedAt instanceof Timestamp)
  ) {
    if (
      options?.hasPendingWrites &&
      (data.createdAt instanceof Timestamp || data.createdAt === null) &&
      (data.updatedAt instanceof Timestamp || data.updatedAt === null)
    ) {
      // Allow local latency-compensated snapshots while serverTimestamp() is still pending
    } else {
      return true;
    }
  }

  const parsed = parseUserAccountDoc(data);
  const canonical = buildUserAccountUpdatePayload(uid, parsed.profile, parsed.preferences, null);
  for (const [field, expectedValue] of Object.entries(canonical)) {
    if (field === 'updatedAt') continue;
    if (data[field] !== expectedValue) {
      return true;
    }
  }
  return false;
}

export function parseUserAccountDoc(data: Record<string, unknown>): {
  profile: UserProfile;
  preferences: AppPreferences;
} {
  const baseProfile = sanitizeProfile(data);
  const avatarImage =
    typeof data.avatarImage === 'string' &&
    data.avatarImage.length > 0 &&
    isAllowedAvatarImageString(data.avatarImage)
      ? data.avatarImage
      : null;

  return {
    profile: {
      ...baseProfile,
      avatarImage,
    },
    preferences: sanitizePreferences({ ...DEFAULT_PREFERENCES, ...data }),
  };
}

export interface PendingPreferencesConflictResolution {
  profile: UserProfile;
  preferences: AppPreferences;
  remoteSignature: string;
  resolvedSignature: string;
  hasPendingLocalChanges: boolean;
  shouldPushToCloud: boolean;
}

/**
 * Resolves conflicts when a remote Firestore account snapshot arrives while local
 * preference changes are still pending in the 150ms debounce queue or awaiting cloud flush.
 *
 * Conflict policy ("Local Pending Writes Win — Field-Level Merge"):
 * - If no local preference save/patch is pending, the remote snapshot is authoritative.
 * - If a granular `pendingPatch` is present, locally modified fields override the remote
 *   snapshot while non-conflicting remote fields are adopted.
 * - If only a full `pendingPreferences` snapshot is present without a granular patch,
 *   the pending local preferences take precedence.
 * - `shouldPushToCloud` is true whenever the resolved account signature differs from
 *   the incoming remote snapshot signature.
 */
export function resolveAccountSnapshotWithPendingPreferences(params: {
  remoteProfile: UserProfile;
  remotePreferences: AppPreferences;
  pendingPreferences: AppPreferences | null;
  pendingPatch?: Partial<AppPreferences> | null;
}): PendingPreferencesConflictResolution {
  const remotePreferences = sanitizePreferences(params.remotePreferences);
  const remoteSignature = computeUserAccountSignature(params.remoteProfile, remotePreferences);

  const patchEntries =
    params.pendingPatch && typeof params.pendingPatch === 'object'
      ? Object.entries(params.pendingPatch).filter(([, value]) => value !== undefined)
      : [];
  const hasPatch = patchEntries.length > 0;
  const hasPendingPrefs = params.pendingPreferences !== null;
  const hasPendingLocalChanges = hasPatch || hasPendingPrefs;

  if (!hasPendingLocalChanges) {
    return {
      profile: params.remoteProfile,
      preferences: remotePreferences,
      remoteSignature,
      resolvedSignature: remoteSignature,
      hasPendingLocalChanges: false,
      shouldPushToCloud: false,
    };
  }

  let mergedPreferences: AppPreferences;
  if (hasPatch) {
    const cleanPatch = Object.fromEntries(patchEntries) as Partial<AppPreferences>;
    mergedPreferences = sanitizePreferences({
      ...remotePreferences,
      ...cleanPatch,
    });
  } else {
    mergedPreferences = sanitizePreferences(params.pendingPreferences!);
  }

  const resolvedSignature = computeUserAccountSignature(params.remoteProfile, mergedPreferences);
  return {
    profile: params.remoteProfile,
    preferences: mergedPreferences,
    remoteSignature,
    resolvedSignature,
    hasPendingLocalChanges: true,
    shouldPushToCloud: resolvedSignature !== remoteSignature,
  };
}

export function buildSavedMatchPayload(
  uid: string,
  match: SavedMatch,
  sortOrder: number,
  createdAt: unknown,
  updatedAt: unknown
): FirestoreSavedMatchPayload {
  const safeId = sanitizeFirestoreId(match.id, 'match');
  const whiteAcc =
    typeof match.whiteAccuracy === 'number' && Number.isFinite(match.whiteAccuracy)
      ? Number(Math.min(100, Math.max(0, match.whiteAccuracy)).toFixed(1))
      : -1;
  const blackAcc =
    typeof match.blackAccuracy === 'number' && Number.isFinite(match.blackAccuracy)
      ? Number(Math.min(100, Math.max(0, match.blackAccuracy)).toFixed(1))
      : -1;
  const whiteElo =
    typeof match.whiteGameElo === 'number' && Number.isFinite(match.whiteGameElo)
      ? Math.round(Math.min(2900, Math.max(400, match.whiteGameElo)))
      : -1;
  const blackElo =
    typeof match.blackGameElo === 'number' && Number.isFinite(match.blackGameElo)
      ? Math.round(Math.min(2900, Math.max(400, match.blackGameElo)))
      : -1;
  const userSide: 'w' | 'b' | 'both' =
    match.userSide === 'w' || match.userSide === 'b' || match.userSide === 'both'
      ? match.userSide
      : 'w';
  const result: SavedMatch['result'] =
    match.result === '1-0' ||
    match.result === '0-1' ||
    match.result === '1/2-1/2' ||
    match.result === '*'
      ? match.result
      : '*';

  return {
    uid: uid.trim().slice(0, 128),
    id: safeId,
    date: (match.date.trim() || 'Today').slice(0, 40),
    whiteName: (match.whiteName.trim() || 'White').slice(0, 60),
    blackName: (match.blackName.trim() || 'Black').slice(0, 60),
    result,
    reason: (match.reason || '').slice(0, 80),
    openingName: (match.openingName.trim() || 'Standard Position').slice(0, 120),
    movesCount: Math.round(Math.min(500, Math.max(0, match.movesCount || 0))),
    pgn: (match.pgn.trim() || '1. e4 e5').slice(0, 20000),
    whiteAccuracy: whiteAcc,
    blackAccuracy: blackAcc,
    whiteGameElo: whiteElo,
    blackGameElo: blackElo,
    userSide,
    sortOrder: Math.max(0, Math.round(sortOrder)),
    createdAt,
    updatedAt,
  };
}

export function computeSavedMatchSignature(
  match: Partial<SavedMatch> & Record<string, unknown>
): string {
  const whiteAccuracy =
    typeof match.whiteAccuracy === 'number' &&
    Number.isFinite(match.whiteAccuracy) &&
    match.whiteAccuracy >= 0
      ? Number(Math.min(100, Math.max(0, match.whiteAccuracy)).toFixed(1))
      : -1;
  const blackAccuracy =
    typeof match.blackAccuracy === 'number' &&
    Number.isFinite(match.blackAccuracy) &&
    match.blackAccuracy >= 0
      ? Number(Math.min(100, Math.max(0, match.blackAccuracy)).toFixed(1))
      : -1;
  const whiteGameElo =
    typeof match.whiteGameElo === 'number' &&
    Number.isFinite(match.whiteGameElo) &&
    match.whiteGameElo >= 400
      ? Math.round(Math.min(2900, Math.max(400, match.whiteGameElo)))
      : -1;
  const blackGameElo =
    typeof match.blackGameElo === 'number' &&
    Number.isFinite(match.blackGameElo) &&
    match.blackGameElo >= 400
      ? Math.round(Math.min(2900, Math.max(400, match.blackGameElo)))
      : -1;
  const userSide =
    match.userSide === 'w' || match.userSide === 'b' || match.userSide === 'both'
      ? match.userSide
      : 'w';

  return JSON.stringify({
    date: typeof match.date === 'string' ? match.date : '',
    whiteName: typeof match.whiteName === 'string' ? match.whiteName : '',
    blackName: typeof match.blackName === 'string' ? match.blackName : '',
    result: typeof match.result === 'string' ? match.result : '*',
    reason: typeof match.reason === 'string' ? match.reason : '',
    openingName: typeof match.openingName === 'string' ? match.openingName : '',
    movesCount: typeof match.movesCount === 'number' ? match.movesCount : 0,
    pgn: typeof match.pgn === 'string' ? match.pgn : '',
    whiteAccuracy,
    blackAccuracy,
    whiteGameElo,
    blackGameElo,
    userSide,
  });
}

export interface SavedMatchSyncItem {
  matchId: string;
  match: SavedMatch;
  signature: string;
  sortOrder: number;
}

export interface SavedMatchSyncPlan {
  retainedMatches: SavedMatch[];
  toCreate: SavedMatchSyncItem[];
  toUpdate: SavedMatchSyncItem[];
  unchanged: string[];
  toDelete: string[];
}

export function planSavedMatchesSync(
  matches: SavedMatch[],
  remoteSignatures: ReadonlyMap<string, string>,
  baseOrderMs = Date.now(),
  maxMatches = MAX_SAVED_MATCHES,
  remoteSortOrders?: ReadonlyMap<string, number>
): SavedMatchSyncPlan {
  const cap = Math.max(1, Math.min(MAX_SAVED_MATCHES, Math.floor(maxMatches)));
  const retainedMatches: SavedMatch[] = [];
  const retainedIds = new Set<string>();
  const toCreate: SavedMatchSyncItem[] = [];
  const toUpdate: SavedMatchSyncItem[] = [];
  const unchanged: string[] = [];

  for (let idx = 0; idx < matches.length && retainedMatches.length < cap; idx++) {
    const rawMatch = matches[idx];
    const matchId = sanitizeFirestoreId(rawMatch.id, `match-${idx + 1}`);
    if (retainedIds.has(matchId)) continue;
    retainedIds.add(matchId);

    const normalizedMatch: SavedMatch = { ...rawMatch, id: matchId };
    retainedMatches.push(normalizedMatch);

    const signature = computeSavedMatchSignature(
      normalizedMatch as unknown as Partial<SavedMatch> & Record<string, unknown>
    );
    const defaultSortOrder = Math.max(0, Math.round(baseOrderMs - (retainedMatches.length - 1) * 1000));
    const existingSig = remoteSignatures.get(matchId);
    const preservedSortOrder = remoteSortOrders?.get(matchId);

    if (existingSig === undefined) {
      toCreate.push({ matchId, match: normalizedMatch, signature, sortOrder: defaultSortOrder });
    } else if (existingSig !== signature) {
      const sortOrder =
        typeof preservedSortOrder === 'number' && preservedSortOrder >= 0
          ? preservedSortOrder
          : defaultSortOrder;
      toUpdate.push({ matchId, match: normalizedMatch, signature, sortOrder });
    } else {
      unchanged.push(matchId);
    }
  }

  const toDelete: string[] = [];
  for (const remoteId of remoteSignatures.keys()) {
    if (!retainedIds.has(remoteId)) {
      toDelete.push(remoteId);
    }
  }

  return {
    retainedMatches,
    toCreate,
    toUpdate,
    unchanged,
    toDelete,
  };
}

function hasSavedMatchRating(match: SavedMatch): boolean {
  return (
    (typeof match.whiteAccuracy === 'number' &&
      Number.isFinite(match.whiteAccuracy) &&
      match.whiteAccuracy >= 0) ||
    (typeof match.blackAccuracy === 'number' &&
      Number.isFinite(match.blackAccuracy) &&
      match.blackAccuracy >= 0) ||
    (typeof match.whiteGameElo === 'number' &&
      Number.isFinite(match.whiteGameElo) &&
      match.whiteGameElo >= 400) ||
    (typeof match.blackGameElo === 'number' &&
      Number.isFinite(match.blackGameElo) &&
      match.blackGameElo >= 400)
  );
}

export function extractSavedMatchUpdatedAtMs(doc: Record<string, unknown>): number | undefined {
  const rawUpdatedAt = doc.updatedAt;
  if (rawUpdatedAt instanceof Timestamp) {
    const ms = rawUpdatedAt.toMillis();
    if (Number.isFinite(ms) && ms > 0) return Math.round(ms);
  }
  if (
    typeof rawUpdatedAt === 'object' &&
    rawUpdatedAt !== null &&
    typeof (rawUpdatedAt as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (rawUpdatedAt as { toMillis: () => number }).toMillis();
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
      return Math.round(ms);
    }
  }
  if (
    typeof rawUpdatedAt === 'object' &&
    rawUpdatedAt !== null &&
    typeof (rawUpdatedAt as { seconds?: unknown }).seconds === 'number' &&
    Number.isFinite((rawUpdatedAt as { seconds: number }).seconds)
  ) {
    const seconds = (rawUpdatedAt as { seconds: number }).seconds;
    const nanoseconds =
      typeof (rawUpdatedAt as { nanoseconds?: unknown }).nanoseconds === 'number' &&
      Number.isFinite((rawUpdatedAt as { nanoseconds: number }).nanoseconds)
        ? (rawUpdatedAt as { nanoseconds: number }).nanoseconds
        : 0;
    const ms = Math.round(seconds * 1000 + nanoseconds / 1_000_000);
    if (ms > 0) return ms;
  }
  if (
    typeof doc.updatedAtMs === 'number' &&
    Number.isFinite(doc.updatedAtMs) &&
    doc.updatedAtMs > 0
  ) {
    return Math.round(doc.updatedAtMs);
  }
  if (typeof rawUpdatedAt === 'number' && Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0) {
    return Math.round(rawUpdatedAt);
  }
  return undefined;
}

export function resolveSavedMatchConflict(
  localMatch: SavedMatch,
  remoteMatch: SavedMatch
): SavedMatch {
  const localTime =
    typeof localMatch.updatedAtMs === 'number' &&
    Number.isFinite(localMatch.updatedAtMs) &&
    localMatch.updatedAtMs > 0
      ? Math.round(localMatch.updatedAtMs)
      : null;
  const remoteTime =
    typeof remoteMatch.updatedAtMs === 'number' &&
    Number.isFinite(remoteMatch.updatedAtMs) &&
    remoteMatch.updatedAtMs > 0
      ? Math.round(remoteMatch.updatedAtMs)
      : null;
  const localRev =
    typeof localMatch.revision === 'number' &&
    Number.isFinite(localMatch.revision) &&
    localMatch.revision >= 1
      ? Math.round(localMatch.revision)
      : null;
  const remoteRev =
    typeof remoteMatch.revision === 'number' &&
    Number.isFinite(remoteMatch.revision) &&
    remoteMatch.revision >= 1
      ? Math.round(remoteMatch.revision)
      : null;

  const mergedUpdatedAtMs =
    localTime !== null && remoteTime !== null
      ? Math.max(localTime, remoteTime)
      : (localTime ?? remoteTime ?? undefined);
  const mergedRevision =
    localRev !== null || remoteRev !== null
      ? Math.max(localRev ?? 1, remoteRev ?? 1)
      : undefined;

  const localHasRating = hasSavedMatchRating(localMatch);
  const remoteHasRating = hasSavedMatchRating(remoteMatch);

  if (localHasRating && !remoteHasRating) {
    return {
      ...remoteMatch,
      whiteAccuracy: localMatch.whiteAccuracy,
      blackAccuracy: localMatch.blackAccuracy,
      whiteGameElo: localMatch.whiteGameElo,
      blackGameElo: localMatch.blackGameElo,
      ...(mergedUpdatedAtMs !== undefined ? { updatedAtMs: mergedUpdatedAtMs } : {}),
      ...(mergedRevision !== undefined ? { revision: mergedRevision } : {}),
    };
  }

  if (!localHasRating && remoteHasRating) {
    return {
      ...remoteMatch,
      ...(mergedUpdatedAtMs !== undefined ? { updatedAtMs: mergedUpdatedAtMs } : {}),
      ...(mergedRevision !== undefined ? { revision: mergedRevision } : {}),
    };
  }

  const localSig = computeSavedMatchSignature(
    localMatch as unknown as Partial<SavedMatch> & Record<string, unknown>
  );
  const remoteSig = computeSavedMatchSignature(
    remoteMatch as unknown as Partial<SavedMatch> & Record<string, unknown>
  );

  if (localSig === remoteSig) {
    return {
      ...remoteMatch,
      ...(mergedUpdatedAtMs !== undefined ? { updatedAtMs: mergedUpdatedAtMs } : {}),
      ...(mergedRevision !== undefined ? { revision: mergedRevision } : {}),
    };
  }

  let localIsNewer = false;
  if (localTime !== null && remoteTime !== null && localTime !== remoteTime) {
    localIsNewer = localTime > remoteTime;
  } else if (localRev !== null && remoteRev !== null && localRev !== remoteRev) {
    localIsNewer = localRev > remoteRev;
  } else if (localRev !== null && localRev > 1 && remoteRev === null) {
    localIsNewer = true;
  } else if (localTime !== null && remoteTime === null) {
    localIsNewer = true;
  }

  if (localIsNewer) {
    return {
      ...remoteMatch,
      ...localMatch,
      id: remoteMatch.id,
      ...(mergedUpdatedAtMs !== undefined ? { updatedAtMs: mergedUpdatedAtMs } : {}),
      ...(mergedRevision !== undefined ? { revision: mergedRevision } : {}),
    };
  }

  return {
    ...localMatch,
    ...remoteMatch,
    id: remoteMatch.id,
    ...(mergedUpdatedAtMs !== undefined ? { updatedAtMs: mergedUpdatedAtMs } : {}),
    ...(mergedRevision !== undefined ? { revision: mergedRevision } : {}),
  };
}

export function mergeLocalAndRemoteMatches(
  localUidMatches: SavedMatch[],
  remoteMatches: SavedMatch[],
  maxMatches = MAX_SAVED_MATCHES,
  options?: { includeLocalOnly?: boolean }
): { mergedMatches: SavedMatch[]; hasUnsyncedLocalChanges: boolean } {
  const cap = Math.max(1, Math.min(MAX_SAVED_MATCHES, Math.floor(maxMatches)));
  const includeLocalOnly = options?.includeLocalOnly ?? true;
  const remoteById = new Map<string, SavedMatch>();
  const remoteSignatures = new Map<string, string>();

  for (let idx = 0; idx < remoteMatches.length; idx++) {
    const rm = remoteMatches[idx];
    const matchId = sanitizeFirestoreId(rm.id, `remote-${idx + 1}`);
    const normalized: SavedMatch = { ...rm, id: matchId };
    if (!remoteById.has(matchId)) {
      remoteById.set(matchId, normalized);
      remoteSignatures.set(
        matchId,
        computeSavedMatchSignature(normalized as unknown as Partial<SavedMatch> & Record<string, unknown>)
      );
    }
  }

  const newLocalOnly: SavedMatch[] = [];
  const localById = new Map<string, SavedMatch>();
  const seenLocalIds = new Set<string>();

  for (let idx = 0; idx < localUidMatches.length; idx++) {
    const lm = localUidMatches[idx];
    const matchId = sanitizeFirestoreId(lm.id, `local-${idx + 1}`);
    if (seenLocalIds.has(matchId)) continue;
    seenLocalIds.add(matchId);
    const normalized: SavedMatch = { ...lm, id: matchId };
    localById.set(matchId, normalized);
    if (includeLocalOnly && !remoteById.has(matchId)) {
      newLocalOnly.push(normalized);
    }
  }

  const mergedRemote: SavedMatch[] = [];
  for (const [matchId, remoteMatch] of remoteById.entries()) {
    const localMatch = localById.get(matchId);
    if (localMatch) {
      mergedRemote.push(resolveSavedMatchConflict(localMatch, remoteMatch));
      continue;
    }
    mergedRemote.push(remoteMatch);
  }

  const mergedMatches = [...newLocalOnly, ...mergedRemote].slice(0, cap);
  const syncPlan = planSavedMatchesSync(mergedMatches, remoteSignatures, Date.now(), cap);
  const hasUnsyncedLocalChanges =
    syncPlan.toCreate.length > 0 ||
    syncPlan.toUpdate.length > 0 ||
    syncPlan.toDelete.length > 0;

  return {
    mergedMatches,
    hasUnsyncedLocalChanges,
  };
}

export function findExcessRemoteMatchIds(
  docs: Array<Record<string, unknown>>,
  maxMatches = MAX_SAVED_MATCHES
): string[] {
  const cap = Math.max(1, Math.min(MAX_SAVED_MATCHES, Math.floor(maxMatches)));
  const sorted = [...docs].sort((a, b) => {
    const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
    const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
    return bOrder - aOrder;
  });

  const excessIds: string[] = [];
  for (let idx = cap; idx < sorted.length; idx++) {
    const docData = sorted[idx];
    const rawId = typeof docData.id === 'string' ? docData.id.trim() : '';
    if (rawId) {
      excessIds.push(rawId);
    }
  }
  return excessIds;
}

export function parseSavedMatchDocs(docs: Array<Record<string, unknown>>): SavedMatch[] {
  const sorted = [...docs].sort((a, b) => {
    const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
    const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
    return bOrder - aOrder;
  });

  const normalized = sorted.slice(0, MAX_SAVED_MATCHES).map((doc) => {
    const updatedAtMs = extractSavedMatchUpdatedAtMs(doc);
    return {
      ...doc,
      whiteAccuracy:
        typeof doc.whiteAccuracy === 'number' && doc.whiteAccuracy >= 0 ? doc.whiteAccuracy : null,
      blackAccuracy:
        typeof doc.blackAccuracy === 'number' && doc.blackAccuracy >= 0 ? doc.blackAccuracy : null,
      whiteGameElo:
        typeof doc.whiteGameElo === 'number' && doc.whiteGameElo >= 400 ? doc.whiteGameElo : null,
      blackGameElo:
        typeof doc.blackGameElo === 'number' && doc.blackGameElo >= 400 ? doc.blackGameElo : null,
      ...(updatedAtMs !== undefined ? { updatedAtMs } : {}),
    };
  });

  return sanitizeSavedMatches(normalized);
}

export function mergeGoogleIdentityIntoProfile(
  currentProfile: UserProfile,
  googleDisplayName: string | null | undefined,
  googlePhotoUrl: string | null | undefined
): UserProfile {
  const isDefaultName =
    !currentProfile.displayName.trim() ||
    currentProfile.displayName.trim() === DEFAULT_PROFILE.displayName;
  const nextDisplayName =
    isDefaultName && googleDisplayName && googleDisplayName.trim()
      ? googleDisplayName.trim().slice(0, 40)
      : currentProfile.displayName.trim().slice(0, 40) || DEFAULT_PROFILE.displayName;

  const hasCustomAvatar =
    typeof currentProfile.avatarImage === 'string' && currentProfile.avatarImage.length > 0;
  const nextAvatarImage =
    !hasCustomAvatar && googlePhotoUrl && isAllowedAvatarImageString(googlePhotoUrl)
      ? googlePhotoUrl
      : currentProfile.avatarImage ?? null;

  return {
    ...currentProfile,
    displayName: nextDisplayName,
    avatarImage: nextAvatarImage,
  };
}
