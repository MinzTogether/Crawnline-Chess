import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILE,
  type SavedMatch,
} from '../types/preferences';
import {
  buildSavedMatchPayload,
  buildUserAccountPayload,
  mergeGoogleIdentityIntoProfile,
  parseSavedMatchDocs,
  parseUserAccountDoc,
  SAVED_MATCH_KEYS,
  USER_ACCOUNT_KEYS,
  VALID_HEX_COLOR_REGEX,
  VALID_ID_REGEX,
} from './userSync';

interface SimulatedAuth {
  uid: string;
  token: {
    email_verified: boolean;
  };
}

interface SimulatedRequest {
  auth: SimulatedAuth | null;
  time: number;
  resource?: {
    data: Record<string, unknown>;
  };
}

function isValidIdRule(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

function isOwnerRule(auth: SimulatedAuth | null, userId: string): boolean {
  return auth !== null && auth.token.email_verified === true && auth.uid === userId;
}

function isValidUserAccountRule(
  data: Record<string, unknown>,
  auth: SimulatedAuth | null,
  userId: string
): boolean {
  if (!auth) return false;
  const keys = Object.keys(data);
  const expectedSet = new Set<string>(USER_ACCOUNT_KEYS);
  if (keys.length !== expectedSet.size) return false;
  for (const k of keys) {
    if (!expectedSet.has(k)) return false;
  }

  return (
    typeof data.uid === 'string' &&
    data.uid.length >= 1 &&
    data.uid.length <= 128 &&
    data.uid === auth.uid &&
    data.uid === userId &&
    typeof data.displayName === 'string' &&
    data.displayName.length >= 1 &&
    data.displayName.length <= 40 &&
    typeof data.title === 'string' &&
    data.title.length >= 1 &&
    data.title.length <= 32 &&
    typeof data.avatarColor === 'string' &&
    data.avatarColor.length === 7 &&
    VALID_HEX_COLOR_REGEX.test(data.avatarColor) &&
    typeof data.avatarImage === 'string' &&
    data.avatarImage.length <= 512000 &&
    typeof data.bio === 'string' &&
    data.bio.length <= 240 &&
    typeof data.appTheme === 'string' &&
    data.appTheme.length >= 1 &&
    data.appTheme.length <= 40 &&
    typeof data.appIcon === 'string' &&
    data.appIcon.length >= 1 &&
    data.appIcon.length <= 40 &&
    typeof data.boardTheme === 'string' &&
    data.boardTheme.length >= 1 &&
    data.boardTheme.length <= 40 &&
    typeof data.pieceStyle === 'string' &&
    data.pieceStyle.length >= 1 &&
    data.pieceStyle.length <= 40 &&
    typeof data.language === 'string' &&
    ['en', 'vi', 'zh-TW', 'ja'].includes(data.language) &&
    typeof data.animationLevel === 'string' &&
    ['off', 'subtle', 'smooth', 'expressive'].includes(data.animationLevel) &&
    typeof data.pieceAnimationType === 'string' &&
    ['glide', 'arc', 'snap', 'slam', 'hop', 'warp'].includes(data.pieceAnimationType) &&
    typeof data.captureEffect === 'string' &&
    ['ring', 'shatter', 'knockback', 'vaporize', 'none'].includes(data.captureEffect) &&
    typeof data.pieceSpeedMs === 'number' &&
    Number.isInteger(data.pieceSpeedMs) &&
    data.pieceSpeedMs >= 60 &&
    data.pieceSpeedMs <= 600 &&
    typeof data.uiSpeedMultiplier === 'number' &&
    data.uiSpeedMultiplier >= 0 &&
    data.uiSpeedMultiplier <= 3 &&
    typeof data.pieceArcHeight === 'number' &&
    Number.isInteger(data.pieceArcHeight) &&
    data.pieceArcHeight >= 0 &&
    data.pieceArcHeight <= 200 &&
    typeof data.impactIntensity === 'number' &&
    Number.isInteger(data.impactIntensity) &&
    data.impactIntensity >= 0 &&
    data.impactIntensity <= 200 &&
    typeof data.animationEasing === 'string' &&
    data.animationEasing.length >= 1 &&
    data.animationEasing.length <= 32 &&
    typeof data.pieceLiftEffect === 'boolean' &&
    typeof data.pieceMoveAnimation === 'boolean' &&
    typeof data.moveTrailEffect === 'boolean' &&
    typeof data.landingRippleEffect === 'boolean' &&
    typeof data.castleRookAnimation === 'boolean' &&
    typeof data.promotionEffect === 'boolean' &&
    typeof data.checkmateAnimation === 'boolean' &&
    typeof data.badgePopAnimation === 'boolean' &&
    typeof data.boardHighlightsAnimation === 'boolean' &&
    typeof data.evalBarAnimation === 'boolean' &&
    typeof data.uiTransitions === 'boolean' &&
    typeof data.showCoordinates === 'boolean' &&
    typeof data.showLegalMoves === 'boolean' &&
    typeof data.showEvalBar === 'boolean' &&
    typeof data.showMaterialDifference === 'boolean' &&
    typeof data.muted === 'boolean' &&
    typeof data.soundPack === 'string' &&
    data.soundPack.length >= 1 &&
    data.soundPack.length <= 32 &&
    typeof data.soundVolume === 'number' &&
    Number.isInteger(data.soundVolume) &&
    data.soundVolume >= 0 &&
    data.soundVolume <= 100 &&
    typeof data.soundMoveCapture === 'boolean' &&
    typeof data.soundCheckAlerts === 'boolean' &&
    typeof data.soundMatchEvents === 'boolean' &&
    typeof data.soundClockAlerts === 'boolean' &&
    typeof data.soundUiCues === 'boolean' &&
    typeof data.analysisDepth === 'number' &&
    Number.isInteger(data.analysisDepth) &&
    data.analysisDepth >= 8 &&
    data.analysisDepth <= 22 &&
    typeof data.multiPv === 'number' &&
    Number.isInteger(data.multiPv) &&
    data.multiPv >= 1 &&
    data.multiPv <= 3 &&
    typeof data.createdAt === 'number' &&
    typeof data.updatedAt === 'number'
  );
}

function isValidSavedMatchRecordRule(
  data: Record<string, unknown>,
  auth: SimulatedAuth | null,
  userId: string,
  matchId: string
): boolean {
  if (!auth) return false;
  const keys = Object.keys(data);
  const expectedSet = new Set<string>(SAVED_MATCH_KEYS);
  if (keys.length !== expectedSet.size) return false;
  for (const k of keys) {
    if (!expectedSet.has(k)) return false;
  }

  return (
    typeof data.uid === 'string' &&
    data.uid.length >= 1 &&
    data.uid.length <= 128 &&
    data.uid === auth.uid &&
    data.uid === userId &&
    typeof data.id === 'string' &&
    data.id.length >= 1 &&
    data.id.length <= 80 &&
    VALID_ID_REGEX.test(data.id) &&
    data.id === matchId &&
    typeof data.date === 'string' &&
    data.date.length >= 1 &&
    data.date.length <= 40 &&
    typeof data.whiteName === 'string' &&
    data.whiteName.length >= 1 &&
    data.whiteName.length <= 60 &&
    typeof data.blackName === 'string' &&
    data.blackName.length >= 1 &&
    data.blackName.length <= 60 &&
    typeof data.result === 'string' &&
    ['1-0', '0-1', '1/2-1/2', '*'].includes(data.result) &&
    typeof data.reason === 'string' &&
    data.reason.length <= 80 &&
    typeof data.openingName === 'string' &&
    data.openingName.length >= 1 &&
    data.openingName.length <= 120 &&
    typeof data.movesCount === 'number' &&
    Number.isInteger(data.movesCount) &&
    data.movesCount >= 0 &&
    data.movesCount <= 500 &&
    typeof data.pgn === 'string' &&
    data.pgn.length >= 1 &&
    data.pgn.length <= 20000 &&
    typeof data.whiteAccuracy === 'number' &&
    data.whiteAccuracy >= -1 &&
    data.whiteAccuracy <= 100 &&
    typeof data.blackAccuracy === 'number' &&
    data.blackAccuracy >= -1 &&
    data.blackAccuracy <= 100 &&
    typeof data.whiteGameElo === 'number' &&
    Number.isInteger(data.whiteGameElo) &&
    data.whiteGameElo >= -1 &&
    data.whiteGameElo <= 2900 &&
    typeof data.blackGameElo === 'number' &&
    Number.isInteger(data.blackGameElo) &&
    data.blackGameElo >= -1 &&
    data.blackGameElo <= 2900 &&
    typeof data.userSide === 'string' &&
    ['w', 'b', 'both'].includes(data.userSide) &&
    typeof data.sortOrder === 'number' &&
    Number.isInteger(data.sortOrder) &&
    data.sortOrder >= 0 &&
    typeof data.createdAt === 'number' &&
    typeof data.updatedAt === 'number'
  );
}

function evaluateUserGet(req: SimulatedRequest, userId: string): boolean {
  return isOwnerRule(req.auth, userId) && isValidIdRule(userId);
}

function evaluateUserCreate(req: SimulatedRequest, userId: string): boolean {
  if (!req.resource) return false;
  const incoming = req.resource.data;
  return (
    isOwnerRule(req.auth, userId) &&
    isValidIdRule(userId) &&
    isValidUserAccountRule(incoming, req.auth, userId) &&
    incoming.createdAt === req.time &&
    incoming.updatedAt === req.time
  );
}

function evaluateUserUpdate(
  req: SimulatedRequest,
  userId: string,
  existing: Record<string, unknown>
): boolean {
  if (!req.resource) return false;
  const incoming = req.resource.data;
  return (
    isOwnerRule(req.auth, userId) &&
    isValidIdRule(userId) &&
    isValidUserAccountRule(incoming, req.auth, userId) &&
    incoming.uid === existing.uid &&
    incoming.createdAt === existing.createdAt &&
    incoming.updatedAt === req.time
  );
}

function evaluateMatchCreate(
  req: SimulatedRequest,
  userId: string,
  matchId: string,
  parentUserDoc: Record<string, unknown> | null
): boolean {
  if (!req.resource || !req.auth) return false;
  const incoming = req.resource.data;
  const parentValid = parentUserDoc !== null && parentUserDoc.uid === req.auth.uid;
  return (
    isOwnerRule(req.auth, userId) &&
    isValidIdRule(userId) &&
    isValidIdRule(matchId) &&
    isValidSavedMatchRecordRule(incoming, req.auth, userId, matchId) &&
    incoming.createdAt === req.time &&
    incoming.updatedAt === req.time &&
    parentValid
  );
}

function evaluateMatchList(
  req: SimulatedRequest,
  userId: string,
  existingMatchDoc: Record<string, unknown>
): boolean {
  if (!req.auth) return false;
  return isOwnerRule(req.auth, userId) && existingMatchDoc.uid === req.auth.uid;
}

describe('Firestore Security Rules & Payload Sync Suite', () => {
  const SERVER_TIME = 1765000000000;
  const USER_1_AUTH: SimulatedAuth = { uid: 'user_1', token: { email_verified: true } };
  const USER_2_AUTH: SimulatedAuth = { uid: 'user_2', token: { email_verified: true } };

  const validUserDoc = buildUserAccountPayload(
    'user_1',
    DEFAULT_PROFILE,
    DEFAULT_PREFERENCES,
    SERVER_TIME,
    SERVER_TIME
  ) as unknown as Record<string, unknown>;

  const sampleMatch: SavedMatch = {
    id: 'match-1',
    date: 'Today',
    whiteName: 'Minzy',
    blackName: 'Stockfish 1600',
    result: '1-0',
    reason: 'Checkmate',
    openingName: 'Italian Game',
    movesCount: 24,
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
    whiteAccuracy: 92.4,
    blackAccuracy: 84.1,
    whiteGameElo: 1850,
    blackGameElo: 1600,
    userSide: 'w',
  };

  const validMatchDoc = buildSavedMatchPayload(
    'user_1',
    sampleMatch,
    SERVER_TIME,
    SERVER_TIME,
    SERVER_TIME
  ) as unknown as Record<string, unknown>;

  test('firebase-blueprint.json and firestore.rules stay synchronized on collections and required keys', () => {
    const blueprintRaw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');
    const blueprint = JSON.parse(blueprintRaw) as {
      entities: Record<string, { required: string[] }>;
      firestore: Record<string, unknown>;
    };
    const rulesSrc = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

    assert.ok(blueprint.firestore['/users/{userId}']);
    assert.ok(blueprint.firestore['/users/{userId}/matches/{matchId}']);
    assert.deepEqual(blueprint.entities.UserAccount.required, [...USER_ACCOUNT_KEYS]);
    assert.deepEqual(blueprint.entities.SavedMatchRecord.required, [...SAVED_MATCH_KEYS]);

    assert.ok(rulesSrc.includes('match /{document=**}'));
    assert.ok(rulesSrc.includes('allow read, write: if false;'));
    assert.ok(rulesSrc.includes('match /users/{userId}'));
    assert.ok(rulesSrc.includes('match /matches/{matchId}'));
  });

  test('all 12 Dirty Dozen adversarial payloads are rejected with PERMISSION_DENIED (false)', () => {
    assert.equal(
      evaluateUserCreate({ auth: null, time: SERVER_TIME, resource: { data: validUserDoc } }, 'user_1'),
      false,
      'dirty_01_unauth_user_create must be denied'
    );

    assert.equal(
      evaluateUserCreate(
        {
          auth: { uid: 'user_1', token: { email_verified: false } },
          time: SERVER_TIME,
          resource: { data: validUserDoc },
        },
        'user_1'
      ),
      false,
      'dirty_02_unverified_email must be denied'
    );

    assert.equal(
      evaluateUserGet({ auth: USER_2_AUTH, time: SERVER_TIME }, 'user_1'),
      false,
      'dirty_03_cross_user_read must be denied'
    );

    assert.equal(
      evaluateUserCreate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, uid: 'user_2' } },
        },
        'user_1'
      ),
      false,
      'dirty_04_uid_spoof must be denied'
    );

    assert.equal(
      evaluateUserUpdate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, isAdmin: true } },
        },
        'user_1',
        validUserDoc
      ),
      false,
      'dirty_05_shadow_field must be denied'
    );

    assert.equal(
      evaluateUserUpdate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, bio: 'x'.repeat(241) } },
        },
        'user_1',
        validUserDoc
      ),
      false,
      'dirty_06_oversized_bio must be denied'
    );

    assert.equal(
      evaluateUserUpdate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, avatarColor: 'javascript:1' } },
        },
        'user_1',
        validUserDoc
      ),
      false,
      'dirty_07_invalid_color_regex must be denied'
    );

    assert.equal(
      evaluateUserUpdate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, updatedAt: SERVER_TIME + 99999 } },
        },
        'user_1',
        validUserDoc
      ),
      false,
      'dirty_08_forged_timestamp must be denied'
    );

    assert.equal(
      evaluateUserUpdate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, createdAt: SERVER_TIME - 50000 } },
        },
        'user_1',
        validUserDoc
      ),
      false,
      'dirty_09_mutate_created_at must be denied'
    );

    assert.equal(
      evaluateMatchCreate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: validMatchDoc },
        },
        'user_1',
        'match-1',
        null
      ),
      false,
      'dirty_10_orphan_match must be denied'
    );

    assert.equal(
      evaluateMatchCreate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validMatchDoc, id: 'match-other' } },
        },
        'user_1',
        'match-1',
        validUserDoc
      ),
      false,
      'dirty_11_match_id_mismatch must be denied'
    );

    assert.equal(
      evaluateMatchList({ auth: USER_2_AUTH, time: SERVER_TIME }, 'user_1', validMatchDoc),
      false,
      'dirty_12_cross_user_match_list must be denied'
    );
  });

  test('valid owner operations pass security rule invariants and round-trip cleanly', () => {
    assert.equal(
      evaluateUserCreate({ auth: USER_1_AUTH, time: SERVER_TIME, resource: { data: validUserDoc } }, 'user_1'),
      true
    );

    assert.equal(
      evaluateUserUpdate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: { ...validUserDoc, displayName: 'Minzy GM' } },
        },
        'user_1',
        validUserDoc
      ),
      true
    );

    assert.equal(
      evaluateMatchCreate(
        {
          auth: USER_1_AUTH,
          time: SERVER_TIME,
          resource: { data: validMatchDoc },
        },
        'user_1',
        'match-1',
        validUserDoc
      ),
      true
    );

    assert.equal(
      evaluateMatchList({ auth: USER_1_AUTH, time: SERVER_TIME }, 'user_1', validMatchDoc),
      true
    );

    const parsedAccount = parseUserAccountDoc(validUserDoc);
    assert.equal(parsedAccount.profile.displayName, DEFAULT_PROFILE.displayName);
    assert.equal(parsedAccount.preferences.appTheme, DEFAULT_PREFERENCES.appTheme);

    const parsedMatches = parseSavedMatchDocs([validMatchDoc]);
    assert.equal(parsedMatches.length, 1);
    assert.equal(parsedMatches[0].id, 'match-1');
    assert.equal(parsedMatches[0].whiteAccuracy, 92.4);
    assert.equal(parsedMatches[0].whiteGameElo, 1850);

    const merged = mergeGoogleIdentityIntoProfile(
      DEFAULT_PROFILE,
      'Minzy Chess',
      'https://lh3.googleusercontent.com/a/default-user'
    );
    assert.equal(merged.displayName, 'Minzy Chess');
    assert.equal(merged.avatarImage, 'https://lh3.googleusercontent.com/a/default-user');
  });
});
