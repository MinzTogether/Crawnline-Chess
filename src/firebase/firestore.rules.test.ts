import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  EmulatorTimestamp,
  FirestoreRulesEmulator,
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
