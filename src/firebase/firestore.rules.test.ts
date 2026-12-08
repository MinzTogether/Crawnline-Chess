import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  EmulatorTimestamp,
  FirestoreRulesEmulator,
  MAX_FIRESTORE_RULE_EXPRESSIONS,
  type EmulatorAuthContext,
} from './rulesEmulator';
import {
  APP_THEMES,
  clearGuestPartition,
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILE,
  getGuestMigrationDecision,
  getPartitionedStorageKey,
  inspectGuestPartition,
  loadPreferences,
  loadProfile,
  loadSavedMatches,
  MATCHES_STORAGE_KEY,
  PIECE_STYLES,
  PREFERENCES_STORAGE_KEY,
  PROFILE_STORAGE_KEY,
  saveMatches,
  savePreferences,
  saveProfile,
  setGuestMigrationDecision,
  SOUND_PACKS,
  type StorageLike,
} from '../types/preferences';
import { BOARD_THEMES } from '../types/chess';
import { APP_ICONS } from '../utils/appIconCatalog';

const NOW = new EmulatorTimestamp(1_735_000_000, 0);
const OTHER_TIME = new EmulatorTimestamp(1_735_000_999, 0);

const VERIFIED_USER_1: EmulatorAuthContext = {
  uid: 'user_1',
  token: {
    email: 'user1@example.com',
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  },
};

const UNVERIFIED_USER_1: EmulatorAuthContext = {
  uid: 'user_1',
  token: {
    email: 'user1@example.com',
    email_verified: false,
    firebase: { sign_in_provider: 'password' },
  },
};

const ANONYMOUS_USER_1: EmulatorAuthContext = {
  uid: 'user_1',
  token: {
    email: null,
    email_verified: false,
    firebase: { sign_in_provider: 'anonymous' },
  },
};

const VERIFIED_USER_2: EmulatorAuthContext = {
  uid: 'user_2',
  token: {
    email: 'user2@example.com',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
  },
};

function makeValidUserAccountPayload(
  uid = 'user_1',
  createdAt = NOW,
  updatedAt = NOW
): Record<string, unknown> {
  return {
    uid,
    displayName: 'Grandmaster Challenger',
    title: 'Club Player',
    avatarColor: '#81B64C',
    avatarImage: '',
    bio: 'Studying Sicilian Najdorf lines with Stockfish.',
    appTheme: 'dark-slate',
    appIcon: 'white-king',
    boardTheme: 'tournament',
    pieceStyle: 'classic',
    language: 'en',
    animationLevel: 'smooth',
    pieceAnimationType: 'arc',
    captureEffect: 'ring',
    pieceSpeedMs: 185,
    uiSpeedMultiplier: 1.0,
    pieceArcHeight: 100,
    impactIntensity: 100,
    animationEasing: 'smooth',
    pieceLiftEffect: true,
    pieceMoveAnimation: true,
    moveTrailEffect: true,
    landingRippleEffect: true,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    uiTransitions: true,
    uiAnimationLevel: 'smooth',
    uiTransitionStyle: 'slide',
    uiStaggerDelayMs: 28,
    uiMicroLiftPx: 2,
    uiPageTransition: true,
    uiStaggerAnimation: true,
    uiModalAnimation: true,
    uiHoverMicroMotion: true,
    uiThemeTransition: true,
    showCoordinates: true,
    showLegalMoves: true,
    showEvalBar: true,
    showMaterialDifference: true,
    muted: false,
    soundPack: 'classic-wood',
    soundVolume: 80,
    soundMoveCapture: true,
    soundCheckAlerts: true,
    soundMatchEvents: true,
    soundClockAlerts: true,
    soundUiCues: true,
    analysisDepth: 16,
    multiPv: 3,
    createdAt,
    updatedAt,
  };
}

function makeValidSavedMatchPayload(
  uid = 'user_1',
  id = 'match_1',
  createdAt = NOW,
  updatedAt = NOW
): Record<string, unknown> {
  return {
    uid,
    id,
    date: 'Dec 5',
    whiteName: 'Grandmaster Challenger',
    blackName: 'Stockfish (Club)',
    result: '1-0',
    reason: 'Checkmate',
    openingName: 'C50 · Italian Game',
    movesCount: 24,
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0',
    whiteAccuracy: 91.4,
    blackAccuracy: 84.2,
    whiteGameElo: 1850,
    blackGameElo: 1620,
    userSide: 'w',
    sortOrder: 1735000000000,
    createdAt,
    updatedAt,
  };
}

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
    removeItem(key: string): void {
      map.delete(key);
    },
  };
}

describe('Firestore Security Rules Emulator — Direct AST Execution of firestore.rules', () => {
  let emulator: FirestoreRulesEmulator;

  beforeEach(() => {
    emulator = FirestoreRulesEmulator.fromRulesFile('firestore.rules');
  });

  it('denies all reads and writes on unmapped paths via the default-deny safety net', () => {
    const res = emulator.evaluate({
      operation: 'get',
      path: '/unmapped_collection/doc_1',
      auth: VERIFIED_USER_1,
      time: NOW,
    });
    assert.equal(res.allowed, false);
  });

  it('Matrix of Auth States: unauthenticated, anonymous, unverified email, cross-UID, and verified owner', () => {
    const validUserDoc = makeValidUserAccountPayload('user_1');

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: null,
        time: NOW,
        requestData: validUserDoc,
      }).allowed,
      false,
      'Unauthenticated user must be denied create'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: ANONYMOUS_USER_1,
        time: NOW,
        requestData: validUserDoc,
      }).allowed,
      false,
      'Anonymous user (email_verified: false) must be denied create'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: UNVERIFIED_USER_1,
        time: NOW,
        requestData: validUserDoc,
      }).allowed,
      false,
      'Unverified email user (email_verified: false) must be denied create'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: VERIFIED_USER_2,
        time: NOW,
        requestData: validUserDoc,
      }).allowed,
      false,
      'Different verified UID (user_2) must be denied create on /users/user_1'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: validUserDoc,
      }).allowed,
      true,
      'Verified owner (user_1) must be allowed to create /users/user_1'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'get',
        path: '/users/user_1',
        auth: UNVERIFIED_USER_1,
        time: NOW,
      }).allowed,
      false,
      'Unverified owner must be denied get on /users/user_1'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'get',
        path: '/users/user_1',
        auth: ANONYMOUS_USER_1,
        time: NOW,
      }).allowed,
      false,
      'Anonymous user must be denied get on /users/user_1'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'get',
        path: '/users/user_1',
        auth: VERIFIED_USER_2,
        time: NOW,
      }).allowed,
      false,
      'Cross-UID user_2 must be denied get on /users/user_1'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'get',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
      }).allowed,
      true,
      'Verified owner user_1 must be allowed get on /users/user_1'
    );
  });

  it('Dirty Dozen 01-12: enforces all 12 adversarial payloads against the real firestore.rules AST', () => {
    const validUser1 = makeValidUserAccountPayload('user_1');

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: null,
        time: NOW,
        requestData: validUser1,
      }).allowed,
      false,
      'dirty_01_unauth_user_create'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: UNVERIFIED_USER_1,
        time: NOW,
        requestData: validUser1,
      }).allowed,
      false,
      'dirty_02_unverified_email'
    );

    emulator.seedDocument('/users/user_1', validUser1);

    assert.equal(
      emulator.evaluate({
        operation: 'get',
        path: '/users/user_1',
        auth: VERIFIED_USER_2,
        time: NOW,
      }).allowed,
      false,
      'dirty_03_cross_user_read'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validUser1, uid: 'user_2' },
      }).allowed,
      false,
      'dirty_04_uid_spoof'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validUser1, isAdmin: true },
      }).allowed,
      false,
      'dirty_05_shadow_field'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validUser1, bio: 'x'.repeat(1000) },
      }).allowed,
      false,
      'dirty_06_oversized_bio'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validUser1, avatarColor: 'javascript:1' },
      }).allowed,
      false,
      'dirty_07_invalid_color_regex'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validUser1, updatedAt: OTHER_TIME },
      }).allowed,
      false,
      'dirty_08_forged_timestamp'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validUser1, createdAt: OTHER_TIME, updatedAt: NOW },
      }).allowed,
      false,
      'dirty_09_mutate_created_at'
    );

    emulator.clearDatabase();
    const validMatch1 = makeValidSavedMatchPayload('user_1', 'match_1');
    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1/matches/match_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: validMatch1,
      }).allowed,
      false,
      'dirty_10_orphan_match (parent /users/user_1 does not exist)'
    );

    emulator.seedDocument('/users/user_1', validUser1);
    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1/matches/match_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...validMatch1, id: 'match_other' },
      }).allowed,
      false,
      'dirty_11_match_id_mismatch'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'list',
        path: '/users/user_1/matches',
        auth: VERIFIED_USER_2,
        time: NOW,
        queryConstraints: [{ field: 'uid', op: '==', value: 'user_1' }],
      }).allowed,
      false,
      'dirty_12_cross_user_match_list'
    );
  });

  it('P1 #3 — Match History list query requires where("uid", "==", uid) and rejects unconstrained collection queries', () => {
    const validUser1 = makeValidUserAccountPayload('user_1');
    const validMatch1 = makeValidSavedMatchPayload('user_1', 'match_1');
    emulator.seedDocument('/users/user_1', validUser1);
    emulator.seedDocument('/users/user_1/matches/match_1', validMatch1);

    const unconstrainedList = emulator.evaluate({
      operation: 'list',
      path: '/users/user_1/matches',
      auth: VERIFIED_USER_1,
      time: NOW,
      queryConstraints: [],
    });
    assert.equal(
      unconstrainedList.allowed,
      false,
      'Collection list query without where("uid", "==", uid) must be denied because rules are not filters'
    );

    const mismatchedUidList = emulator.evaluate({
      operation: 'list',
      path: '/users/user_1/matches',
      auth: VERIFIED_USER_1,
      time: NOW,
      queryConstraints: [{ field: 'uid', op: '==', value: 'user_2' }],
    });
    assert.equal(mismatchedUidList.allowed, false);

    const unverifiedList = emulator.evaluate({
      operation: 'list',
      path: '/users/user_1/matches',
      auth: UNVERIFIED_USER_1,
      time: NOW,
      queryConstraints: [{ field: 'uid', op: '==', value: 'user_1' }],
    });
    assert.equal(unverifiedList.allowed, false);

    const constrainedVerifiedList = emulator.evaluate({
      operation: 'list',
      path: '/users/user_1/matches',
      auth: VERIFIED_USER_1,
      time: NOW,
      queryConstraints: [{ field: 'uid', op: '==', value: 'user_1' }],
    });
    assert.equal(
      constrainedVerifiedList.allowed,
      true,
      'Collection list query with where("uid", "==", uid) by verified owner must succeed'
    );
  });

  it('P1 #2 — Validates all 14 actual enum fields (rejecting invalid strings of valid length and accepting catalog values)', () => {
    const baseUser = makeValidUserAccountPayload('user_1');
    emulator.seedDocument('/users/user_1', baseUser);

    const invalidUserEnumCases: Array<{ field: string; badValue: string }> = [
      { field: 'appTheme', badValue: 'neon-cyberpunk-unknown' },
      { field: 'appIcon', badValue: 'golden-dragon' },
      { field: 'boardTheme', badValue: 'lava-volcano' },
      { field: 'pieceStyle', badValue: 'hologram-3d' },
      { field: 'language', badValue: 'fr' },
      { field: 'animationLevel', badValue: 'extreme' },
      { field: 'pieceAnimationType', badValue: 'teleport' },
      { field: 'captureEffect', badValue: 'fireworks' },
      { field: 'animationEasing', badValue: 'bounce-hard' },
      { field: 'uiAnimationLevel', badValue: 'hyper' },
      { field: 'uiTransitionStyle', badValue: 'flip3d' },
      { field: 'soundPack', badValue: 'heavy-metal' },
    ];

    for (const { field, badValue } of invalidUserEnumCases) {
      const res = emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseUser, [field]: badValue },
      });
      assert.equal(
        res.allowed,
        false,
        `Expected firestore.rules to reject invalid enum ${field}="${badValue}"`
      );
    }

    for (const theme of APP_THEMES) {
      const res = emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseUser, appTheme: theme.id },
      });
      assert.equal(res.allowed, true, `Expected valid appTheme "${theme.id}" to be allowed`);
    }

    for (const icon of APP_ICONS) {
      const res = emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseUser, appIcon: icon.id },
      });
      assert.equal(res.allowed, true, `Expected valid appIcon "${icon.id}" to be allowed`);
    }

    for (const boardThemeId of Object.keys(BOARD_THEMES)) {
      const res = emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseUser, boardTheme: boardThemeId },
      });
      assert.equal(res.allowed, true, `Expected valid boardTheme "${boardThemeId}" to be allowed`);
    }

    for (const pieceStyleId of Object.keys(PIECE_STYLES)) {
      const res = emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseUser, pieceStyle: pieceStyleId },
      });
      assert.equal(res.allowed, true, `Expected valid pieceStyle "${pieceStyleId}" to be allowed`);
    }

    for (const pack of SOUND_PACKS) {
      const res = emulator.evaluate({
        operation: 'update',
        path: '/users/user_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseUser, soundPack: pack.id },
      });
      assert.equal(res.allowed, true, `Expected valid soundPack "${pack.id}" to be allowed`);
    }

    const baseMatch = makeValidSavedMatchPayload('user_1', 'match_1');
    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1/matches/match_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseMatch, result: '2-0' },
      }).allowed,
      false,
      'Expected invalid match result enum "2-0" to be rejected'
    );

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/user_1/matches/match_1',
        auth: VERIFIED_USER_1,
        time: NOW,
        requestData: { ...baseMatch, userSide: 'spectator' },
      }).allowed,
      false,
      'Expected invalid match userSide enum "spectator" to be rejected'
    );

    for (const validResult of ['1-0', '0-1', '1/2-1/2', '*']) {
      for (const validSide of ['w', 'b', 'both']) {
        const res = emulator.evaluate({
          operation: 'create',
          path: '/users/user_1/matches/match_1',
          auth: VERIFIED_USER_1,
          time: NOW,
          requestData: { ...baseMatch, result: validResult, userSide: validSide },
        });
        assert.equal(
          res.allowed,
          true,
          `Expected valid match enums result="${validResult}", userSide="${validSide}" to be allowed`
        );
      }
    }
  });

  it('keeps actual evaluated expression counts of every rule branch well below the 1,000-expression Firestore limit', () => {
    const validUser1 = makeValidUserAccountPayload('user_1');
    const validMatch1 = makeValidSavedMatchPayload('user_1', 'match_1');

    const userCreateRes = emulator.evaluate({
      operation: 'create',
      path: '/users/user_1',
      auth: VERIFIED_USER_1,
      time: NOW,
      requestData: validUser1,
    });
    assert.equal(userCreateRes.allowed, true);
    assert.ok(
      userCreateRes.expressionCount > 0 &&
        userCreateRes.expressionCount < MAX_FIRESTORE_RULE_EXPRESSIONS * 0.65,
      `Expected /users/{userId} create expressionCount (${userCreateRes.expressionCount}) to be well under 650 (limit ${MAX_FIRESTORE_RULE_EXPRESSIONS})`
    );

    const userGetRes = emulator.evaluate({
      operation: 'get',
      path: '/users/user_1',
      auth: VERIFIED_USER_1,
      time: NOW,
    });
    assert.equal(userGetRes.allowed, true);
    assert.ok(userGetRes.expressionCount < 100);

    const userUpdateRes = emulator.evaluate({
      operation: 'update',
      path: '/users/user_1',
      auth: VERIFIED_USER_1,
      time: NOW,
      requestData: { ...validUser1, displayName: 'Updated Name' },
    });
    assert.equal(userUpdateRes.allowed, true);
    assert.ok(
      userUpdateRes.expressionCount > 0 &&
        userUpdateRes.expressionCount < MAX_FIRESTORE_RULE_EXPRESSIONS * 0.65,
      `Expected /users/{userId} update expressionCount (${userUpdateRes.expressionCount}) to be well under 650 (limit ${MAX_FIRESTORE_RULE_EXPRESSIONS})`
    );

    const matchCreateRes = emulator.evaluate({
      operation: 'create',
      path: '/users/user_1/matches/match_1',
      auth: VERIFIED_USER_1,
      time: NOW,
      requestData: validMatch1,
    });
    assert.equal(matchCreateRes.allowed, true);
    assert.ok(
      matchCreateRes.expressionCount > 0 &&
        matchCreateRes.expressionCount < MAX_FIRESTORE_RULE_EXPRESSIONS * 0.4,
      `Expected /users/{userId}/matches/{matchId} create expressionCount (${matchCreateRes.expressionCount}) to be well under 400`
    );

    const matchUpdateRes = emulator.evaluate({
      operation: 'update',
      path: '/users/user_1/matches/match_1',
      auth: VERIFIED_USER_1,
      time: NOW,
      requestData: { ...validMatch1, whiteAccuracy: 95.5 },
    });
    assert.equal(matchUpdateRes.allowed, true);
    assert.ok(
      matchUpdateRes.expressionCount > 0 &&
        matchUpdateRes.expressionCount < MAX_FIRESTORE_RULE_EXPRESSIONS * 0.4,
      `Expected /users/{userId}/matches/{matchId} update expressionCount (${matchUpdateRes.expressionCount}) to be well under 400`
    );

    const matchListRes = emulator.evaluate({
      operation: 'list',
      path: '/users/user_1/matches',
      auth: VERIFIED_USER_1,
      time: NOW,
      queryConstraints: [{ field: 'uid', op: '==', value: 'user_1' }],
    });
    assert.equal(matchListRes.allowed, true);
    assert.ok(matchListRes.expressionCount < 100);

    const matchDeleteRes = emulator.evaluate({
      operation: 'delete',
      path: '/users/user_1/matches/match_1',
      auth: VERIFIED_USER_1,
      time: NOW,
    });
    assert.equal(matchDeleteRes.allowed, true);
    assert.ok(matchDeleteRes.expressionCount < 150);
  });
});

describe('P1 #1 — LocalStorage UID Partitioning & Explicit Guest Migration Consent', () => {
  it('isolates Account A, Account B, and Guest data into separate LocalStorage keys', () => {
    const storage = createMemoryStorage();

    assert.equal(getPartitionedStorageKey(PROFILE_STORAGE_KEY, null), PROFILE_STORAGE_KEY);
    assert.equal(getPartitionedStorageKey(PROFILE_STORAGE_KEY, 'guest'), PROFILE_STORAGE_KEY);
    assert.equal(
      getPartitionedStorageKey(PROFILE_STORAGE_KEY, 'uid_A'),
      `${PROFILE_STORAGE_KEY}__uid_uid_A`
    );
    assert.equal(
      getPartitionedStorageKey(PREFERENCES_STORAGE_KEY, 'uid_B'),
      `${PREFERENCES_STORAGE_KEY}__uid_uid_B`
    );
    assert.equal(
      getPartitionedStorageKey(MATCHES_STORAGE_KEY, 'uid_A'),
      `${MATCHES_STORAGE_KEY}__uid_uid_A`
    );

    saveProfile(
      {
        ...DEFAULT_PROFILE,
        displayName: 'Alice Grandmaster',
        title: 'GM',
      },
      storage,
      'uid_A'
    );
    savePreferences(
      {
        ...DEFAULT_PREFERENCES,
        appTheme: 'crimson-noir',
      },
      storage,
      'uid_A'
    );
    saveMatches(
      [
        {
          id: 'alice-match-1',
          date: 'Dec 5',
          whiteName: 'Alice Grandmaster',
          blackName: 'Stockfish',
          result: '1-0',
          reason: 'Checkmate',
          openingName: 'Italian Game',
          movesCount: 22,
          pgn: '1. e4 e5 2. Nf3 Nc6 1-0',
          userSide: 'w',
        },
      ],
      storage,
      'uid_A'
    );

    const bobProfile = loadProfile(storage, 'uid_B');
    const bobPrefs = loadPreferences(storage, 'uid_B');
    const bobMatches = loadSavedMatches(storage, 'uid_B');

    assert.equal(
      bobProfile.displayName,
      DEFAULT_PROFILE.displayName,
      'Account B must never inherit Account A profile'
    );
    assert.equal(
      bobPrefs.appTheme,
      DEFAULT_PREFERENCES.appTheme,
      'Account B must never inherit Account A preferences'
    );
    assert.equal(bobMatches.length, 0, 'Account B must never inherit Account A match history');

    const guestSnap = inspectGuestPartition(storage);
    assert.equal(
      guestSnap.hasAnyGuestData,
      false,
      'Account A data must not pollute the Guest partition'
    );
  });

  it('tracks guest partition data and requires explicit per-UID consent before migrating', () => {
    const storage = createMemoryStorage();

    saveProfile(
      {
        ...DEFAULT_PROFILE,
        displayName: 'Offline Guest Tactician',
      },
      storage,
      null
    );
    saveMatches(
      [
        {
          id: 'guest-match-1',
          date: 'Dec 5',
          whiteName: 'Offline Guest Tactician',
          blackName: 'Stockfish',
          result: '0-1',
          reason: 'Resignation',
          openingName: 'Sicilian Defense',
          movesCount: 31,
          pgn: '1. e4 c5 0-1',
          userSide: 'w',
        },
      ],
      storage,
      null
    );

    const snap = inspectGuestPartition(storage);
    assert.equal(snap.hasAnyGuestData, true);
    assert.equal(snap.hasCustomProfile, true);
    assert.equal(snap.hasMatches, true);
    assert.equal(snap.guestMatches.length, 1);

    assert.equal(getGuestMigrationDecision('uid_B', storage), null);
    setGuestMigrationDecision('uid_B', 'declined', storage);
    assert.equal(getGuestMigrationDecision('uid_B', storage), 'declined');
    assert.equal(getGuestMigrationDecision('uid_C', storage), null);

    clearGuestPartition(storage);
    const afterClear = inspectGuestPartition(storage);
    assert.equal(afterClear.hasAnyGuestData, false);
  });
});

export function parseFirestoreEmulatorHost(
  rawHost: string | undefined
): { host: string; port: number } | null {
  if (!rawHost || !rawHost.trim()) return null;
  const trimmed = rawHost.trim();
  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const host = trimmed.slice(0, lastColon).trim();
  const port = Number.parseInt(trimmed.slice(lastColon + 1).trim(), 10);
  if (!host || !Number.isFinite(port) || port <= 0 || port > 65535) {
    return null;
  }
  return { host, port };
}

export async function executeRealFirestoreRulesUnitTestingSuite(
  testEnv: RulesTestEnvironment
): Promise<void> {
  await testEnv.clearFirestore();

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const anonymousDb = testEnv
    .authenticatedContext('user_1', {
      email_verified: false,
      firebase: { sign_in_provider: 'anonymous' },
    })
    .firestore();
  const unverifiedDb = testEnv
    .authenticatedContext('user_1', {
      email: 'user1@example.com',
      email_verified: false,
      firebase: { sign_in_provider: 'password' },
    })
    .firestore();
  const verifiedUser1Db = testEnv
    .authenticatedContext('user_1', {
      email: 'user1@example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'password' },
    })
    .firestore();
  const verifiedUser2Db = testEnv
    .authenticatedContext('user_2', {
      email: 'user2@example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'google.com' },
    })
    .firestore();

  const validUser1Payload = {
    ...makeValidUserAccountPayload('user_1'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Default-deny safety net on unmapped paths
  await assertFails(getDoc(doc(verifiedUser1Db, 'unmapped_collection', 'doc_1')));

  // Dirty 01: Unauthenticated user create
  await assertFails(setDoc(doc(unauthDb, 'users', 'user_1'), validUser1Payload));

  // Anonymous user create
  await assertFails(setDoc(doc(anonymousDb, 'users', 'user_1'), validUser1Payload));

  // Dirty 02: Unverified email create
  await assertFails(setDoc(doc(unverifiedDb, 'users', 'user_1'), validUser1Payload));

  // Cross-UID create
  await assertFails(setDoc(doc(verifiedUser2Db, 'users', 'user_1'), validUser1Payload));

  // Dirty 04: UID spoofing on create
  await assertFails(
    setDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      ...validUser1Payload,
      uid: 'user_2',
    })
  );

  // Dirty 10: Orphaned match creation before parent /users/user_1 exists
  const validMatch1Payload = {
    ...makeValidSavedMatchPayload('user_1', 'match_1'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(
    setDoc(doc(verifiedUser1Db, 'users', 'user_1', 'matches', 'match_1'), validMatch1Payload)
  );

  // Verified owner creates /users/user_1
  await assertSucceeds(setDoc(doc(verifiedUser1Db, 'users', 'user_1'), validUser1Payload));

  // Dirty 03: Cross-user read & unverified/anonymous read
  await assertFails(getDoc(doc(verifiedUser2Db, 'users', 'user_1')));
  await assertFails(getDoc(doc(unverifiedDb, 'users', 'user_1')));
  await assertFails(getDoc(doc(anonymousDb, 'users', 'user_1')));
  await assertSucceeds(getDoc(doc(verifiedUser1Db, 'users', 'user_1')));

  // Dirty 05: Shadow field injection
  await assertFails(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      isAdmin: true,
      updatedAt: serverTimestamp(),
    })
  );

  // Dirty 06: Oversized payload
  await assertFails(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      bio: 'x'.repeat(1000),
      updatedAt: serverTimestamp(),
    })
  );

  // Dirty 07: Invalid color regex & invalid enum
  await assertFails(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      avatarColor: 'javascript:1',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      appTheme: 'neon-cyberpunk-unknown',
      updatedAt: serverTimestamp(),
    })
  );

  // Dirty 08: Forged timestamp (client timestamp instead of request.time / serverTimestamp())
  await assertFails(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      displayName: 'Forged Time',
      updatedAt: Timestamp.fromMillis(1_700_000_000_000),
    })
  );

  // Dirty 09: Mutating immutable createdAt
  await assertFails(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      createdAt: Timestamp.fromMillis(1_700_000_000_000),
      updatedAt: serverTimestamp(),
    })
  );

  // Valid update by verified owner with serverTimestamp()
  await assertSucceeds(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1'), {
      displayName: 'Verified Grandmaster',
      appTheme: 'obsidian-cyber',
      updatedAt: serverTimestamp(),
    })
  );

  // Dirty 11: Match ID mismatch
  await assertFails(
    setDoc(doc(verifiedUser1Db, 'users', 'user_1', 'matches', 'match_1'), {
      ...validMatch1Payload,
      id: 'match_other',
    })
  );

  // Valid match creation after parent /users/user_1 exists
  await assertSucceeds(
    setDoc(doc(verifiedUser1Db, 'users', 'user_1', 'matches', 'match_1'), validMatch1Payload)
  );

  // Valid match rating update
  await assertSucceeds(
    updateDoc(doc(verifiedUser1Db, 'users', 'user_1', 'matches', 'match_1'), {
      whiteAccuracy: 96.4,
      whiteGameElo: 2350,
      updatedAt: serverTimestamp(),
    })
  );

  // Dirty 12 & P1 #3: Cross-user match listing & unconstrained list query
  await assertFails(
    getDocs(
      query(collection(verifiedUser2Db, 'users', 'user_1', 'matches'), where('uid', '==', 'user_1'))
    )
  );
  await assertFails(getDocs(collection(verifiedUser1Db, 'users', 'user_1', 'matches')));
  await assertSucceeds(
    getDocs(
      query(collection(verifiedUser1Db, 'users', 'user_1', 'matches'), where('uid', '==', 'user_1'))
    )
  );

  // Valid match deletion by verified owner
  await assertSucceeds(deleteDoc(doc(verifiedUser1Db, 'users', 'user_1', 'matches', 'match_1')));
}

describe('Firebase Emulator Suite (@firebase/rules-unit-testing) — Live Firestore Security Rules Verification', () => {
  it('configures firebase.json and @firebase/rules-unit-testing assertions and requires an active emulator when REQUIRE_FIRESTORE_EMULATOR=1', async () => {
    const firebaseJsonPath = path.resolve(process.cwd(), 'firebase.json');
    assert.equal(fs.existsSync(firebaseJsonPath), true, 'firebase.json must exist at repository root');
    const firebaseConfig = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf8')) as {
      firestore?: { rules?: string };
      emulators?: { firestore?: { host?: string; port?: number } };
    };
    assert.equal(firebaseConfig.firestore?.rules, 'firestore.rules');
    assert.equal(firebaseConfig.emulators?.firestore?.port, 8080);

    // Verify @firebase/rules-unit-testing assertion helpers are active
    await assertSucceeds(Promise.resolve('allowed'));
    await assertFails(Promise.reject(Object.assign(new Error('PERMISSION_DENIED'), { code: 'permission-denied' })));

    assert.deepEqual(parseFirestoreEmulatorHost('127.0.0.1:8080'), {
      host: '127.0.0.1',
      port: 8080,
    });
    assert.equal(parseFirestoreEmulatorHost(undefined), null);

    if (process.env.REQUIRE_FIRESTORE_EMULATOR === '1') {
      assert.ok(
        parseFirestoreEmulatorHost(process.env.FIRESTORE_EMULATOR_HOST) !== null,
        'FIRESTORE_EMULATOR_HOST must be set when REQUIRE_FIRESTORE_EMULATOR=1'
      );
    }
  });

  it('executes all Auth states, Dirty Dozen 01-12, and query constraints against the official Firebase Firestore Emulator when FIRESTORE_EMULATOR_HOST is active', async (t) => {
    const emulatorEndpoint = parseFirestoreEmulatorHost(process.env.FIRESTORE_EMULATOR_HOST);
    if (!emulatorEndpoint) {
      if (process.env.REQUIRE_FIRESTORE_EMULATOR === '1') {
        assert.fail(
          'REQUIRE_FIRESTORE_EMULATOR=1 is set, but FIRESTORE_EMULATOR_HOST is not configured.'
        );
      }
      t.skip(
        'FIRESTORE_EMULATOR_HOST is not set in local environment; live emulator suite runs via `npm run test:rules:emulator` and in CI.'
      );
      return;
    }

    const rulesSource = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const testEnv = await initializeTestEnvironment({
      projectId: 'demo-crownline-chess',
      firestore: {
        rules: rulesSource,
        host: emulatorEndpoint.host,
        port: emulatorEndpoint.port,
      },
    });

    try {
      await executeRealFirestoreRulesUnitTestingSuite(testEnv);
    } finally {
      await testEnv.cleanup();
    }
  });
});

