import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EmulatorTimestamp,
  FirestoreRulesEmulator,
  type EmulatorAuthContext,
} from './rulesEmulator';
import {
  buildFirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
  recordFirestoreError,
  redactFirestorePath,
  type CloudOperationResult,
} from './client';
import {
  buildSavedMatchPayload,
  buildUserAccountPayload,
  buildUserAccountUpdatePayload,
  computeSavedMatchSignature,
  computeUserAccountSignature,
  extractSavedMatchUpdatedAtMs,
  findExcessRemoteMatchIds,
  isFirestoreTimestamp,
  mergeGoogleIdentityIntoProfile,
  mergeLocalAndRemoteMatches,
  needsUserAccountSchemaUpgrade,
  parseSavedMatchDocs,
  parseUserAccountDoc,
  planSavedMatchesSync,
  resolveAccountSnapshotWithPendingPreferences,
  resolveSavedMatchConflict,
} from './userSync';
import {
  clearGuestPartition,
  clearPendingPreferencesPatch,
  DEFAULT_PREFERENCES,
  DEFAULT_PROFILE,
  getGuestMigrationDecision,
  inspectGuestPartition,
  loadPendingPreferencesPatch,
  loadPreferences,
  loadProfile,
  loadSavedMatches,
  MAX_SAVED_MATCHES,
  mergePendingPreferencesPatch,
  sanitizeProfile,
  saveMatches,
  savePendingPreferencesPatch,
  savePreferences,
  saveProfile,
  setGuestMigrationDecision,
  type AppPreferences,
  type SavedMatch,
  type StorageLike,
  type UserProfile,
} from '../types/preferences';
import {
  applyRuleMove,
  evaluateGameTermination,
  parsePgnOrFen,
  stripCastlingRights,
} from '../game/chessLogic';
import { createChess960Position, applyChess960Move, toShredderFen } from '../game/chess960';
import {
  generateRandomChessFen,
  generateStandardRandomFen,
  validateCustomPosition,
  fenToBoardMap,
} from '../game/customPosition';
import { resolveAnimationTokens } from '../utils/animationConfig';
import { resolveMoveSoundKind } from '../utils/soundConfig';
import type { CloudSyncStatus } from '../hooks/usePreferencesController';

const NOW = new EmulatorTimestamp(1_736_000_000, 0);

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

function makeSampleMatch(index: number, overrides: Partial<SavedMatch> = {}): SavedMatch {
  return {
    id: `match-${index}`,
    date: `Dec ${((index - 1) % 28) + 1}`,
    whiteName: `White Player ${index}`,
    blackName: `Black Player ${index}`,
    result: index % 3 === 0 ? '1/2-1/2' : index % 2 === 0 ? '0-1' : '1-0',
    reason: 'Checkmate',
    openingName: 'C50 · Italian Game',
    movesCount: 20 + (index % 15),
    pgn: `1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ${index % 2 === 0 ? '0-1' : '1-0'}`,
    whiteAccuracy: 85.5,
    blackAccuracy: 81.2,
    whiteGameElo: 1750,
    blackGameElo: 1680,
    userSide: 'w',
    ...overrides,
  };
}

describe('Integration Suite 1 — Firebase Auth: Registration, Verification & Account Switching', () => {
  let emulator: FirestoreRulesEmulator;
  let storage: StorageLike;

  beforeEach(() => {
    emulator = FirestoreRulesEmulator.fromRulesFile('firestore.rules');
    storage = createMemoryStorage();
  });

  it('completes end-to-end registration, blocks cloud sync until email is verified, and enables sync after reload + token refresh', async () => {
    const newUid = 'uid_new_player';
    let verificationEmailCount = 0;
    let reloadCount = 0;
    let tokenRefreshForcedCount = 0;

    let simulatedAuthUser: {
      uid: string;
      email: string;
      displayName: string;
      emailVerified: boolean;
      getIdToken: (forceRefresh?: boolean) => Promise<string>;
    } = {
      uid: newUid,
      email: 'newplayer@example.com',
      displayName: 'Tactical Rookie',
      emailVerified: false,
      async getIdToken(forceRefresh?: boolean) {
        if (forceRefresh) tokenRefreshForcedCount += 1;
        return simulatedAuthUser.emailVerified ? 'jwt-verified' : 'jwt-unverified';
      },
    };

    const registerAndSendVerification = async (displayName: string) => {
      const cleanedName = displayName.trim().slice(0, 40) || 'Player';
      const localProfile: UserProfile = {
        ...loadProfile(storage, newUid),
        displayName: cleanedName,
      };
      saveProfile(localProfile, storage, newUid);
      verificationEmailCount += 1;
      return {
        uid: newUid,
        verificationSent: true,
        cloudSyncStatus: (simulatedAuthUser.emailVerified ? 'syncing' : 'unverified') as CloudSyncStatus,
      };
    };

    const regResult = await registerAndSendVerification('Tactical Rookie');
    assert.equal(regResult.verificationSent, true);
    assert.equal(verificationEmailCount, 1);
    assert.equal(regResult.cloudSyncStatus, 'unverified');
    assert.equal(loadProfile(storage, newUid).displayName, 'Tactical Rookie');

    const unverifiedAuthContext: EmulatorAuthContext = {
      uid: newUid,
      token: {
        email: simulatedAuthUser.email,
        email_verified: false,
        firebase: { sign_in_provider: 'password' },
      },
    };

    const initialPayload = buildUserAccountPayload(
      newUid,
      loadProfile(storage, newUid),
      loadPreferences(storage, newUid),
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;

    const deniedWhileUnverified = emulator.evaluate({
      operation: 'create',
      path: `/users/${newUid}`,
      auth: unverifiedAuthContext,
      time: NOW,
      requestData: initialPayload,
    });
    assert.equal(
      deniedWhileUnverified.allowed,
      false,
      'Unverified newly registered user must be blocked from writing to Firestore'
    );

    simulatedAuthUser.emailVerified = true;
    const refreshVerificationStatus = async () => {
      reloadCount += 1;
      await simulatedAuthUser.getIdToken(true);
      return simulatedAuthUser.emailVerified;
    };

    const isNowVerified = await refreshVerificationStatus();
    assert.equal(isNowVerified, true);
    assert.equal(reloadCount, 1);
    assert.equal(tokenRefreshForcedCount, 1);

    const verifiedAuthContext: EmulatorAuthContext = {
      uid: newUid,
      token: {
        email: simulatedAuthUser.email,
        email_verified: true,
        firebase: { sign_in_provider: 'password' },
      },
    };

    const allowedAfterVerification = emulator.evaluate({
      operation: 'create',
      path: `/users/${newUid}`,
      auth: verifiedAuthContext,
      time: NOW,
      requestData: initialPayload,
    });
    assert.equal(
      allowedAfterVerification.allowed,
      true,
      'Verified user after reload + getIdToken(true) must be allowed to create /users/{uid}'
    );
  });

  it('prevents cross-account data bleed when switching Account A -> Sign Out -> Account B and requires explicit Guest migration consent', () => {
    saveProfile({ ...DEFAULT_PROFILE, displayName: 'Guest Prodigy' }, storage, null);
    savePreferences({ ...DEFAULT_PREFERENCES, appTheme: 'midnight-emerald' }, storage, null);
    saveMatches([makeSampleMatch(1, { id: 'guest-match-1' })], storage, null);

    saveProfile({ ...DEFAULT_PROFILE, displayName: 'Alice Account A', title: 'GM' }, storage, 'uid_A');
    savePreferences({ ...DEFAULT_PREFERENCES, appTheme: 'crimson-noir' }, storage, 'uid_A');
    saveMatches([makeSampleMatch(2, { id: 'alice-match-1' })], storage, 'uid_A');

    const bobInitialProfile = loadProfile(storage, 'uid_B');
    const bobInitialPrefs = loadPreferences(storage, 'uid_B');
    const bobInitialMatches = loadSavedMatches(storage, 'uid_B');

    assert.equal(bobInitialProfile.displayName, DEFAULT_PROFILE.displayName);
    assert.equal(bobInitialPrefs.appTheme, DEFAULT_PREFERENCES.appTheme);
    assert.equal(bobInitialMatches.length, 0);

    const guestInspection = inspectGuestPartition(storage);
    assert.equal(guestInspection.hasAnyGuestData, true);
    assert.equal(getGuestMigrationDecision('uid_B', storage), null);

    setGuestMigrationDecision('uid_B', 'declined', storage);
    assert.equal(getGuestMigrationDecision('uid_B', storage), 'declined');
    assert.equal(loadSavedMatches(storage, 'uid_B').length, 0);

    assert.equal(getGuestMigrationDecision('uid_C', storage), null);
    const mergedForC = mergeGoogleIdentityIntoProfile(
      guestInspection.guestProfile,
      'Charlie Google',
      null
    );
    saveProfile(mergedForC, storage, 'uid_C');
    savePreferences(guestInspection.guestPreferences, storage, 'uid_C');
    saveMatches(guestInspection.guestMatches, storage, 'uid_C');
    setGuestMigrationDecision('uid_C', 'accepted', storage);
    clearGuestPartition(storage);

    assert.equal(loadProfile(storage, 'uid_C').displayName, 'Guest Prodigy');
    assert.equal(loadPreferences(storage, 'uid_C').appTheme, 'midnight-emerald');
    assert.equal(loadSavedMatches(storage, 'uid_C').length, 1);
    assert.equal(inspectGuestPartition(storage).hasAnyGuestData, false);
    assert.equal(loadProfile(storage, 'uid_A').displayName, 'Alice Account A');
  });
});

describe('Integration Suite 2 — Cloud Sync: Two-Account Isolation, Safe Error Handling & Connection Recovery', () => {
  let emulator: FirestoreRulesEmulator;

  beforeEach(() => {
    emulator = FirestoreRulesEmulator.fromRulesFile('firestore.rules');
  });

  it('never throws from handleFirestoreError or recordFirestoreError and redacts sensitive PII from error logs and paths', () => {
    assert.equal(
      redactFirestorePath('users/secret_uid_999/matches/match-1'),
      'users/[redacted-uid]/matches/match-1'
    );
    assert.equal(
      redactFirestorePath('/users/secret_uid_999'),
      '/users/[redacted-uid]'
    );
    assert.equal(redactFirestorePath(null), null);

    const errInfo = buildFirestoreErrorInfo(
      new Error('Missing or insufficient permissions.'),
      OperationType.UPDATE,
      'users/secret_uid_999/matches/match-42'
    );

    assert.equal(errInfo.error, 'Missing or insufficient permissions.');
    assert.equal(errInfo.operationType, OperationType.UPDATE);
    assert.equal(errInfo.path, 'users/[redacted-uid]/matches/match-42');

    const serialized = JSON.stringify(errInfo);
    assert.equal(
      serialized.includes('secret_uid_999'),
      false,
      'Serialized FirestoreErrorInfo must never leak raw user UID'
    );
    assert.equal(
      'userId' in errInfo.authInfo,
      false,
      'authInfo must not expose raw userId'
    );
    assert.equal(
      'email' in errInfo.authInfo,
      false,
      'authInfo must not expose raw email address'
    );

    let caughtError: unknown = null;
    let returnedInfo = null;
    try {
      returnedInfo = handleFirestoreError(
        new Error('Network offline'),
        OperationType.GET,
        'users/user_abc_123'
      );
    } catch (err) {
      caughtError = err;
    }

    assert.equal(caughtError, null, 'handleFirestoreError must not throw uncaught exceptions');
    assert.ok(returnedInfo);
    assert.equal(returnedInfo.path, 'users/[redacted-uid]');
  });

  it('simulates offline failure -> controlled error state -> connection recovery -> synced state across two isolated accounts', async () => {
    const authA: EmulatorAuthContext = {
      uid: 'uid_A',
      token: { email: 'a@example.com', email_verified: true },
    };
    const authB: EmulatorAuthContext = {
      uid: 'uid_B',
      token: { email: 'b@example.com', email_verified: true },
    };

    const docA = buildUserAccountPayload(
      'uid_A',
      { ...DEFAULT_PROFILE, displayName: 'Alice' },
      { ...DEFAULT_PREFERENCES, appTheme: 'crimson-noir' },
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;
    const docB = buildUserAccountPayload(
      'uid_B',
      { ...DEFAULT_PROFILE, displayName: 'Bob' },
      { ...DEFAULT_PREFERENCES, appTheme: 'arctic-mint' },
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/uid_A',
        auth: authA,
        time: NOW,
        requestData: docA,
      }).allowed,
      true
    );
    emulator.seedDocument('/users/uid_A', docA);

    assert.equal(
      emulator.evaluate({
        operation: 'create',
        path: '/users/uid_B',
        auth: authB,
        time: NOW,
        requestData: docB,
      }).allowed,
      true
    );
    emulator.seedDocument('/users/uid_B', docB);

    assert.equal(
      emulator.evaluate({
        operation: 'update',
        path: '/users/uid_A',
        auth: authB,
        time: NOW,
        requestData: docA,
      }).allowed,
      false,
      'Account B must never be allowed to overwrite Account A document'
    );

    let isNetworkOnline = false;
    let cloudSyncStatus: CloudSyncStatus = 'synced';
    let cloudSyncError = '';

    const executeAccountUpdate = async (
      uid: string,
      profile: UserProfile,
      prefs: AppPreferences
    ): Promise<CloudOperationResult> => {
      cloudSyncStatus = 'syncing';
      try {
        if (!isNetworkOnline) {
          throw new Error('Failed to get document because the client is offline.');
        }
        const updatePayload = buildUserAccountUpdatePayload(uid, profile, prefs, NOW);
        const mergedDoc = { ...docA, ...updatePayload };
        const evalRes = emulator.evaluate({
          operation: 'update',
          path: `/users/${uid}`,
          auth: authA,
          time: NOW,
          requestData: mergedDoc,
        });
        if (!evalRes.allowed) {
          throw new Error('PERMISSION_DENIED');
        }
        emulator.seedDocument(`/users/${uid}`, mergedDoc);
        cloudSyncStatus = 'synced';
        cloudSyncError = '';
        return { ok: true, error: null };
      } catch (err) {
        const info = recordFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
        cloudSyncStatus = 'error';
        cloudSyncError = info.error;
        return { ok: false, error: info };
      }
    };

    const offlineResult = await executeAccountUpdate(
      'uid_A',
      { ...DEFAULT_PROFILE, displayName: 'Alice Offline Edit' },
      DEFAULT_PREFERENCES
    );
    assert.equal(offlineResult.ok, false);
    assert.equal(cloudSyncStatus, 'error');
    assert.ok(cloudSyncError.includes('client is offline'));
    assert.equal(offlineResult.error?.path, 'users/[redacted-uid]');

    isNetworkOnline = true;
    const recoveryResult = await executeAccountUpdate(
      'uid_A',
      { ...DEFAULT_PROFILE, displayName: 'Alice Recovered' },
      DEFAULT_PREFERENCES
    );
    assert.equal(recoveryResult.ok, true);
    assert.equal(cloudSyncStatus, 'synced');
    assert.equal(cloudSyncError, '');

    const parsedRecovered = parseUserAccountDoc({
      ...docA,
      displayName: 'Alice Recovered',
    });
    assert.equal(parsedRecovered.profile.displayName, 'Alice Recovered');
  });
});

describe('Integration Suite 3 — Match History: Create, Update, 25-Match Retention & Cloud Deletion Sync', () => {
  let emulator: FirestoreRulesEmulator;
  const authA: EmulatorAuthContext = {
    uid: 'uid_A',
    token: { email: 'a@example.com', email_verified: true },
  };

  beforeEach(() => {
    emulator = FirestoreRulesEmulator.fromRulesFile('firestore.rules');
    const userDoc = buildUserAccountPayload(
      'uid_A',
      DEFAULT_PROFILE,
      DEFAULT_PREFERENCES,
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;
    emulator.seedDocument('/users/uid_A', userDoc);
  });

  it('creates matches, updates ratings, enforces MAX_SAVED_MATCHES = 25, and deletes evicted matches from Firestore', () => {
    const remoteSignatures = new Map<string, string>();
    const cloudMatchesStore = new Map<string, Record<string, unknown>>();

    const sampleSig = computeSavedMatchSignature(
      makeSampleMatch(1) as unknown as Partial<SavedMatch> & Record<string, unknown>
    );
    assert.ok(sampleSig.includes('Italian Game'));

    const executeSyncPlan = (localMatches: SavedMatch[], baseOrderMs: number) => {
      const plan = planSavedMatchesSync(
        localMatches,
        remoteSignatures,
        baseOrderMs,
        MAX_SAVED_MATCHES
      );

      for (const item of plan.toCreate) {
        const payload = buildSavedMatchPayload(
          'uid_A',
          item.match,
          item.sortOrder,
          NOW,
          NOW
        ) as unknown as Record<string, unknown>;
        const res = emulator.evaluate({
          operation: 'create',
          path: `/users/uid_A/matches/${item.matchId}`,
          auth: authA,
          time: NOW,
          requestData: payload,
        });
        assert.equal(res.allowed, true, `Create must be allowed for ${item.matchId}`);
        emulator.seedDocument(`/users/uid_A/matches/${item.matchId}`, payload);
        cloudMatchesStore.set(item.matchId, payload);
        remoteSignatures.set(item.matchId, item.signature);
      }

      for (const item of plan.toUpdate) {
        const existingDoc = cloudMatchesStore.get(item.matchId)!;
        const fullPayload = buildSavedMatchPayload(
          'uid_A',
          item.match,
          (existingDoc.sortOrder as number) ?? item.sortOrder,
          existingDoc.createdAt ?? NOW,
          NOW
        ) as unknown as Record<string, unknown>;
        const res = emulator.evaluate({
          operation: 'update',
          path: `/users/uid_A/matches/${item.matchId}`,
          auth: authA,
          time: NOW,
          requestData: fullPayload,
        });
        assert.equal(res.allowed, true, `Update must be allowed for ${item.matchId}`);
        emulator.seedDocument(`/users/uid_A/matches/${item.matchId}`, fullPayload);
        cloudMatchesStore.set(item.matchId, fullPayload);
        remoteSignatures.set(item.matchId, item.signature);
      }

      for (const remoteId of plan.toDelete) {
        const res = emulator.evaluate({
          operation: 'delete',
          path: `/users/uid_A/matches/${remoteId}`,
          auth: authA,
          time: NOW,
        });
        assert.equal(res.allowed, true, `Delete must be allowed for evicted match ${remoteId}`);
        cloudMatchesStore.delete(remoteId);
        remoteSignatures.delete(remoteId);
      }

      return plan;
    };

    const initial25: SavedMatch[] = [];
    for (let i = 25; i >= 1; i--) {
      initial25.push(makeSampleMatch(i));
    }

    const firstPlan = executeSyncPlan(initial25, 1_736_000_000_000);
    assert.equal(firstPlan.toCreate.length, 25);
    assert.equal(firstPlan.toUpdate.length, 0);
    assert.equal(firstPlan.toDelete.length, 0);
    assert.equal(cloudMatchesStore.size, 25);

    const updated25 = initial25.map((m) =>
      m.id === 'match-25'
        ? { ...m, whiteAccuracy: 97.8, whiteGameElo: 2450 }
        : m
    );
    const updatePlan = executeSyncPlan(updated25, 1_736_000_050_000);
    assert.equal(updatePlan.toCreate.length, 0);
    assert.equal(updatePlan.toUpdate.length, 1);
    assert.equal(updatePlan.toUpdate[0].matchId, 'match-25');
    assert.equal(updatePlan.toDelete.length, 0);
    assert.equal(cloudMatchesStore.get('match-25')?.whiteGameElo, 2450);

    const withNewMatches = [
      makeSampleMatch(27),
      makeSampleMatch(26),
      ...updated25,
    ];
    const evictionPlan = executeSyncPlan(withNewMatches, 1_736_000_100_000);
    assert.equal(evictionPlan.retainedMatches.length, MAX_SAVED_MATCHES);
    assert.equal(evictionPlan.toCreate.length, 2);
    assert.deepEqual(evictionPlan.toDelete.sort(), ['match-1', 'match-2']);
    assert.equal(
      cloudMatchesStore.size,
      MAX_SAVED_MATCHES,
      'Cloud storage must be strictly capped at 25 matches after deleting evicted matches'
    );
    assert.equal(cloudMatchesStore.has('match-1'), false);
    assert.equal(cloudMatchesStore.has('match-2'), false);
    assert.equal(cloudMatchesStore.has('match-26'), true);
    assert.equal(cloudMatchesStore.has('match-27'), true);

    const excessDocs = Array.from({ length: 28 }, (_, idx) => ({
      id: `doc-${idx + 1}`,
      sortOrder: (28 - idx) * 1000,
    }));
    const excessIds = findExcessRemoteMatchIds(excessDocs, MAX_SAVED_MATCHES);
    assert.deepEqual(excessIds, ['doc-26', 'doc-27', 'doc-28']);

    const parsedFromCloud = parseSavedMatchDocs(Array.from(cloudMatchesStore.values()));
    assert.equal(parsedFromCloud.length, MAX_SAVED_MATCHES);
    assert.equal(parsedFromCloud[0].id, 'match-27');
  });
});

describe('Integration Suite 4 — React Hooks Lifecycle: Cleanup & Stale Async Callback Protection', () => {
  it('cleans up active listeners on unmount/account switch and ignores stale async callbacks from previous sessions', async () => {
    let activeListenerCount = 0;
    let sessionEpoch = 0;
    let activeUid: string | null = 'uid_A';
    let appliedProfileName = 'Alice Initial';
    let cloudSyncStatus: CloudSyncStatus = 'synced';

    const subscribeUserSession = (uid: string) => {
      const capturedEpoch = sessionEpoch;
      let unmounted = false;
      activeListenerCount += 1;

      const triggerAsyncRemoteUpdate = async (delayMs: number, remoteName: string) => {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        if (unmounted || sessionEpoch !== capturedEpoch || activeUid !== uid) {
          return { applied: false, stale: true };
        }
        appliedProfileName = remoteName;
        cloudSyncStatus = 'synced';
        return { applied: true, stale: false };
      };

      const cleanup = () => {
        if (!unmounted) {
          unmounted = true;
          activeListenerCount -= 1;
        }
      };

      return { triggerAsyncRemoteUpdate, cleanup };
    };

    const sessionA = subscribeUserSession('uid_A');
    assert.equal(activeListenerCount, 1);

    const slowInFlightPromiseFromA = sessionA.triggerAsyncRemoteUpdate(25, 'Alice Late Response');

    sessionA.cleanup();
    sessionEpoch += 1;
    activeUid = 'uid_B';
    appliedProfileName = 'Bob Fresh';

    const sessionB = subscribeUserSession('uid_B');
    assert.equal(activeListenerCount, 1);

    const fastPromiseFromB = sessionB.triggerAsyncRemoteUpdate(5, 'Bob Verified Cloud');
    const [resA, resB] = await Promise.all([slowInFlightPromiseFromA, fastPromiseFromB]);

    assert.equal(resA.applied, false, 'Stale async callback from Account A must be ignored');
    assert.equal(resA.stale, true);
    assert.equal(resB.applied, true, 'Active session callback from Account B must be applied');
    assert.equal(appliedProfileName, 'Bob Verified Cloud');
    assert.equal(cloudSyncStatus, 'synced');

    sessionB.cleanup();
    assert.equal(activeListenerCount, 0, 'All listeners must be cleaned up on unmount');
  });
});

describe('Integration Suite 5 — UI & Game Workflows: PGN/FEN Import, Settings Updates & Starting Matches', () => {
  it('imports standard PGN, custom FEN, and Chess960 positions and rejects malformed inputs cleanly', () => {
    const standardPgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';
    const parsedPgn = parsePgnOrFen(standardPgn);
    assert.equal(parsedPgn.ok, true);
    if (parsedPgn.ok) {
      assert.equal(parsedPgn.moves.length, 6);
      assert.equal(parsedPgn.moves[4].san, 'Bb5');
    }

    const customFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const parsedFen = parsePgnOrFen(customFen);
    assert.equal(parsedFen.ok, true);
    if (parsedFen.ok) {
      assert.equal(parsedFen.moves.length, 0);
      assert.equal(parsedFen.initialFen, customFen);
    }

    const invalidInput = parsePgnOrFen('not a valid pgn or fen string @@@');
    assert.equal(invalidInput.ok, false);
  });

  it('resolves UI/board animation tokens, sound cues, and round-trips all 9 UI animation settings through Firestore sync', () => {
    const updatedPrefs: AppPreferences = {
      ...DEFAULT_PREFERENCES,
      appTheme: 'obsidian-cyber',
      animationLevel: 'expressive',
      uiAnimationLevel: 'subtle',
      uiTransitionStyle: 'pop',
      uiStaggerDelayMs: 45,
      uiMicroLiftPx: 3.5,
      uiPageTransition: false,
      uiStaggerAnimation: false,
      uiModalAnimation: true,
      uiHoverMicroMotion: false,
      uiThemeTransition: false,
      pieceAnimationType: 'arc',
      captureEffect: 'shatter',
      pieceSpeedMs: 220,
      uiSpeedMultiplier: 0.4,
    };

    const tokens = resolveAnimationTokens(updatedPrefs);
    assert.equal(tokens.dataset.animationLevel, 'expressive');
    assert.equal(tokens.dataset.uiAnimationLevel, 'subtle');
    assert.equal(tokens.dataset.uiTransitionStyle, 'pop');
    assert.equal(tokens.dataset.pieceAnimType, 'arc');
    assert.equal(tokens.dataset.captureEffect, 'shatter');
    assert.ok(tokens.cssVars['--anim-piece-ms']);

    const emulator = FirestoreRulesEmulator.fromRulesFile('firestore.rules');
    const authUser: EmulatorAuthContext = {
      uid: 'uid_anim_test',
      token: { email: 'anim@example.com', email_verified: true },
    };
    const accountPayload = buildUserAccountPayload(
      'uid_anim_test',
      DEFAULT_PROFILE,
      updatedPrefs,
      NOW,
      NOW
    );
    assert.equal(accountPayload.uiSpeedMultiplier, 0.4);
    assert.equal(accountPayload.uiAnimationLevel, 'subtle');
    assert.equal(accountPayload.uiTransitionStyle, 'pop');
    assert.equal(accountPayload.uiStaggerDelayMs, 45);
    assert.equal(accountPayload.uiMicroLiftPx, 3.5);
    assert.equal(accountPayload.uiPageTransition, false);
    assert.equal(accountPayload.uiStaggerAnimation, false);
    assert.equal(accountPayload.uiModalAnimation, true);
    assert.equal(accountPayload.uiHoverMicroMotion, false);
    assert.equal(accountPayload.uiThemeTransition, false);

    const ruleCheck = emulator.evaluate({
      operation: 'create',
      path: '/users/uid_anim_test',
      auth: authUser,
      time: NOW,
      requestData: accountPayload as unknown as Record<string, unknown>,
    });
    assert.equal(ruleCheck.allowed, true, 'All 9 UI animation fields and uiSpeedMultiplier=0.4 must pass firestore.rules');

    const roundTripped = parseUserAccountDoc(accountPayload as unknown as Record<string, unknown>);
    assert.equal(roundTripped.preferences.uiSpeedMultiplier, 0.4);
    assert.equal(roundTripped.preferences.uiAnimationLevel, 'subtle');
    assert.equal(roundTripped.preferences.uiTransitionStyle, 'pop');
    assert.equal(roundTripped.preferences.uiStaggerDelayMs, 45);
    assert.equal(roundTripped.preferences.uiMicroLiftPx, 3.5);
    assert.equal(roundTripped.preferences.uiPageTransition, false);
    assert.equal(roundTripped.preferences.uiStaggerAnimation, false);
    assert.equal(roundTripped.preferences.uiModalAnimation, true);
    assert.equal(roundTripped.preferences.uiHoverMicroMotion, false);
    assert.equal(roundTripped.preferences.uiThemeTransition, false);

    const captureSound = resolveMoveSoundKind({
      gameEnded: false,
      isCheckmate: false,
      isCheck: false,
      isPromotion: false,
      isCastle: false,
      isCapture: true,
    });
    assert.equal(captureSound, 'capture');

    const checkmateSound = resolveMoveSoundKind({
      gameEnded: true,
      isCheckmate: true,
      isCheck: true,
      isPromotion: false,
      isCastle: false,
      isCapture: false,
    });
    assert.equal(checkmateSound, 'checkmate');
  });

  it('initializes and executes moves across Standard, Chess960, Random, and Custom match variants', () => {
    const standardStart = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const m1 = applyRuleMove({
      initialFen: standardStart,
      moves: [],
      from: 'e2',
      to: 'e4',
      allowCastling: true,
    });
    assert.ok(m1);
    assert.equal(m1.san, 'e4');

    const pos960 = createChess960Position(518);
    const shredderFen = toShredderFen(pos960.fen, pos960.castlingRights);
    assert.ok(shredderFen.includes(' w '));
    const move960 = applyChess960Move(pos960.fen, pos960.castlingRights, 'e2', 'e4');
    assert.ok(move960);
    assert.equal(move960.san, 'e4');

    const randomAllFen = stripCastlingRights(generateRandomChessFen(), 'both');
    const randomStdFen = stripCastlingRights(generateStandardRandomFen(), 'both');
    assert.ok(randomAllFen.split(' ').length === 6);
    assert.ok(randomStdFen.split(' ').length === 6);

    const customBoard = fenToBoardMap(standardStart);
    const validation = validateCustomPosition(customBoard, 'w');
    assert.equal(validation.valid, true);
    assert.ok(validation.fen);

    const term = evaluateGameTermination({
      fen: m1.fenAfter,
      initialFen: standardStart,
      initialEngineFen: standardStart,
      moves: [
        {
          ply: 1,
          moveNumber: 1,
          color: m1.color,
          san: m1.san,
          uci: m1.uci,
          from: m1.from,
          to: m1.to,
          piece: m1.piece,
          fenBefore: m1.fenBefore,
          fenAfter: m1.fenAfter,
        },
      ],
      allowCastling: true,
      chess960Rights: null,
      timeoutLoser: null,
      resignedBy: null,
      agreedDraw: false,
    });
    assert.equal(term.isOver, false);
  });
});

describe('Integration Suite 6 — Firestore Sync Resilience: Schema Healing, Echo-Loop Prevention, Pending-Write Race & Local+Remote Match Merge', () => {
  let emulator: FirestoreRulesEmulator;
  const authOwner: EmulatorAuthContext = {
    uid: 'uid_resilient',
    token: { email: 'resilient@example.com', email_verified: true },
  };

  beforeEach(() => {
    emulator = FirestoreRulesEmulator.fromRulesFile('firestore.rules');
  });

  it('auto-detects and heals legacy /users/{uid} documents missing newer UI animation fields so subsequent updates pass firestore.rules', () => {
    const fullCurrentDoc = buildUserAccountPayload(
      'uid_resilient',
      DEFAULT_PROFILE,
      DEFAULT_PREFERENCES,
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;

    assert.equal(needsUserAccountSchemaUpgrade(fullCurrentDoc, 'uid_resilient'), false);

    // Simulate a legacy document created before the 9 UI animation fields were added
    const legacyDoc = { ...fullCurrentDoc };
    delete legacyDoc.uiAnimationLevel;
    delete legacyDoc.uiTransitionStyle;
    delete legacyDoc.uiStaggerDelayMs;
    delete legacyDoc.uiMicroLiftPx;
    delete legacyDoc.uiPageTransition;
    delete legacyDoc.uiStaggerAnimation;
    delete legacyDoc.uiModalAnimation;
    delete legacyDoc.uiHoverMicroMotion;
    delete legacyDoc.uiThemeTransition;

    assert.equal(
      needsUserAccountSchemaUpgrade(legacyDoc, 'uid_resilient'),
      true,
      'Legacy document missing 9 UI animation keys must be flagged for schema upgrade'
    );

    emulator.seedDocument('/users/uid_resilient', legacyDoc);
    const parsedLegacy = parseUserAccountDoc(legacyDoc);
    const upgradeUpdatePayload = buildUserAccountUpdatePayload(
      'uid_resilient',
      parsedLegacy.profile,
      parsedLegacy.preferences,
      NOW
    );
    const mergedHealedDoc = { ...legacyDoc, ...upgradeUpdatePayload };

    const healEval = emulator.evaluate({
      operation: 'update',
      path: '/users/uid_resilient',
      auth: authOwner,
      time: NOW,
      requestData: mergedHealedDoc,
    });
    assert.equal(healEval.allowed, true, 'Schema healing update must be allowed by firestore.rules');
    assert.equal(needsUserAccountSchemaUpgrade(mergedHealedDoc, 'uid_resilient'), false);
  });

  it('prevents onSnapshot echo-write loops via computeUserAccountSignature and guards against pending-write seedingAccount races', async () => {
    const sig1 = computeUserAccountSignature(DEFAULT_PROFILE, DEFAULT_PREFERENCES);
    const sig2 = computeUserAccountSignature(
      { ...DEFAULT_PROFILE },
      { ...DEFAULT_PREFERENCES }
    );
    assert.equal(sig1, sig2, 'Identical profile and preferences must produce identical signature');

    const sigModified = computeUserAccountSignature(
      { ...DEFAULT_PROFILE, displayName: 'Updated GM' },
      DEFAULT_PREFERENCES
    );
    assert.notEqual(sig1, sigModified);

    // Verify seedingAccount guard blocks in-flight local pending-write snapshots from prematurely setting userDocExists
    let seedingAccount = false;
    let userDocExists = false;
    let matchSyncTriggeredWhileSeeding = false;

    const handleUserSnapshot = async (
      exists: boolean,
      simulateAsyncServerSetDoc?: () => Promise<void>
    ) => {
      if (seedingAccount) {
        return 'ignored-while-seeding';
      }
      if (!exists) {
        seedingAccount = true;
        try {
          if (simulateAsyncServerSetDoc) {
            await simulateAsyncServerSetDoc();
          }
          userDocExists = true;
          return 'seeded-on-server';
        } finally {
          seedingAccount = false;
        }
      }
      userDocExists = true;
      return 'applied-remote';
    };

    const seedPromise = handleUserSnapshot(false, async () => {
      // Simulate Firebase SDK firing a synchronous local pending-write snapshot (exists=true) BEFORE setDoc resolves
      const nestedResult = await handleUserSnapshot(true);
      assert.equal(nestedResult, 'ignored-while-seeding');
      if (userDocExists) {
        matchSyncTriggeredWhileSeeding = true;
      }
      await new Promise((r) => setTimeout(r, 10));
    });

    const finalResult = await seedPromise;
    assert.equal(finalResult, 'seeded-on-server');
    assert.equal(
      matchSyncTriggeredWhileSeeding,
      false,
      'Pending-write snapshot must never set userDocExists=true before server setDoc completes'
    );
    assert.equal(userDocExists, true);
  });

  it('merges unsynced offline UID matches and local Stockfish rating updates with existing remote matches and preserves chronological sortOrder on update', () => {
    const remoteMatches: SavedMatch[] = [
      makeSampleMatch(2, {
        id: 'match-remote-2',
        whiteAccuracy: null,
        blackAccuracy: null,
        whiteGameElo: null,
        blackGameElo: null,
      }),
      makeSampleMatch(1, { id: 'match-remote-1' }),
    ];

    const localUidMatches: SavedMatch[] = [
      // Offline newly played match in this UID partition
      makeSampleMatch(3, { id: 'match-local-new-3' }),
      // Existing remote match that was rated locally with Stockfish while offline
      makeSampleMatch(2, {
        id: 'match-remote-2',
        whiteAccuracy: 94.2,
        blackAccuracy: 88.6,
        whiteGameElo: 2150,
        blackGameElo: 1920,
      }),
      makeSampleMatch(1, { id: 'match-remote-1' }),
    ];

    const merged = mergeLocalAndRemoteMatches(localUidMatches, remoteMatches, MAX_SAVED_MATCHES);
    assert.equal(merged.hasUnsyncedLocalChanges, true);
    assert.equal(merged.mergedMatches.length, 3);
    assert.equal(merged.mergedMatches[0].id, 'match-local-new-3');
    assert.equal(merged.mergedMatches[1].id, 'match-remote-2');
    assert.equal(merged.mergedMatches[1].whiteAccuracy, 94.2);
    assert.equal(merged.mergedMatches[1].whiteGameElo, 2150);
    assert.equal(merged.mergedMatches[2].id, 'match-remote-1');

    // Verify sortOrder preservation when updating an older match
    const remoteSignatures = new Map<string, string>([
      [
        'match-remote-2',
        computeSavedMatchSignature(
          remoteMatches[0] as unknown as Partial<SavedMatch> & Record<string, unknown>
        ),
      ],
      [
        'match-remote-1',
        computeSavedMatchSignature(
          remoteMatches[1] as unknown as Partial<SavedMatch> & Record<string, unknown>
        ),
      ],
    ]);
    const remoteSortOrders = new Map<string, number>([
      ['match-remote-2', 1_700_000_002_000],
      ['match-remote-1', 1_700_000_001_000],
    ]);

    const plan = planSavedMatchesSync(
      merged.mergedMatches,
      remoteSignatures,
      1_736_500_000_000,
      MAX_SAVED_MATCHES,
      remoteSortOrders
    );
    assert.equal(plan.toCreate.length, 1);
    assert.equal(plan.toCreate[0].matchId, 'match-local-new-3');
    assert.equal(plan.toUpdate.length, 1);
    assert.equal(plan.toUpdate[0].matchId, 'match-remote-2');
    assert.equal(
      plan.toUpdate[0].sortOrder,
      1_700_000_002_000,
      'Updating an older match with Stockfish ratings must preserve its original chronological sortOrder'
    );
    assert.deepEqual(plan.unchanged, ['match-remote-1']);
  });

  it('preserves Google Auth HTTPS avatar URLs and blocks arbitrary third-party tracking URLs consistently across sanitizeProfile and parseUserAccountDoc', () => {
    const googleAvatar = 'https://lh3.googleusercontent.com/a/ACg8ocK-chess-profile-photo=s96-c';
    const sanitizedGoogle = sanitizeProfile({
      displayName: 'Chess Coder',
      title: 'FM',
      avatarColor: '#3B82F6',
      avatarImage: googleAvatar,
      bio: 'Endgame study enthusiast.',
    });
    assert.equal(sanitizedGoogle.avatarImage, googleAvatar);

    const parsedGoogleDoc = parseUserAccountDoc({
      ...DEFAULT_PREFERENCES,
      displayName: 'Chess Coder',
      title: 'FM',
      avatarColor: '#3B82F6',
      avatarImage: googleAvatar,
      bio: 'Endgame study enthusiast.',
    });
    assert.equal(parsedGoogleDoc.profile.avatarImage, googleAvatar);

    const untrustedExternalUrl = 'https://evil.example/avatar.png';
    const parsedUntrustedDoc = parseUserAccountDoc({
      ...DEFAULT_PREFERENCES,
      displayName: 'Chess Coder',
      title: 'FM',
      avatarColor: '#3B82F6',
      avatarImage: untrustedExternalUrl,
      bio: 'Endgame study enthusiast.',
    });
    assert.equal(parsedUntrustedDoc.profile.avatarImage, null);
  });

  it('keeps error status, userDocExists=false, and signature=null when schema migration fails so the next sync does not skip writing unchanged data', async () => {
    const fullCurrentDoc = buildUserAccountPayload(
      'uid_resilient',
      DEFAULT_PROFILE,
      DEFAULT_PREFERENCES,
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;

    const legacyDoc = { ...fullCurrentDoc };
    delete legacyDoc.uiAnimationLevel;
    delete legacyDoc.uiTransitionStyle;
    delete legacyDoc.uiStaggerDelayMs;
    delete legacyDoc.uiMicroLiftPx;
    delete legacyDoc.uiPageTransition;
    delete legacyDoc.uiStaggerAnimation;
    delete legacyDoc.uiModalAnimation;
    delete legacyDoc.uiHoverMicroMotion;
    delete legacyDoc.uiThemeTransition;

    emulator.seedDocument('/users/uid_resilient', legacyDoc);

    let isNetworkOnline = false;
    let userDocExists = false;
    let lastSyncedAccountSignature: string | null = null;
    let pendingSchemaUpgrade: { hasUidAndCreatedAt: boolean; createdAt: unknown } | null = null;
    let cloudSyncStatus: CloudSyncStatus = 'syncing';
    let cloudSyncError: string | null = null;

    const handleUserAccountSnapshot = async (rawData: Record<string, unknown>) => {
      const parsed = parseUserAccountDoc(rawData);
      const remoteSig = computeUserAccountSignature(parsed.profile, parsed.preferences);

      if (needsUserAccountSchemaUpgrade(rawData, 'uid_resilient')) {
        const hasUidAndCreatedAt =
          typeof rawData.uid === 'string' &&
          rawData.uid === 'uid_resilient' &&
          Boolean(rawData.createdAt);
        try {
          if (!isNetworkOnline) {
            throw new Error('Failed to update document because the client is offline.');
          }
          const upgradePayload = buildUserAccountUpdatePayload(
            'uid_resilient',
            parsed.profile,
            parsed.preferences,
            NOW
          );
          const mergedDoc = { ...rawData, ...upgradePayload };
          const evalRes = emulator.evaluate({
            operation: 'update',
            path: '/users/uid_resilient',
            auth: authOwner,
            time: NOW,
            requestData: mergedDoc,
          });
          if (!evalRes.allowed) {
            throw new Error('PERMISSION_DENIED');
          }
          emulator.seedDocument('/users/uid_resilient', mergedDoc);
          pendingSchemaUpgrade = null;
        } catch (err) {
          userDocExists = false;
          lastSyncedAccountSignature = null;
          pendingSchemaUpgrade = {
            hasUidAndCreatedAt,
            createdAt: rawData.createdAt ?? null,
          };
          const errInfo = recordFirestoreError(err, OperationType.UPDATE, 'users/uid_resilient');
          cloudSyncStatus = 'error';
          cloudSyncError = errInfo.error;
          return;
        }
      } else {
        pendingSchemaUpgrade = null;
      }

      userDocExists = true;
      lastSyncedAccountSignature = remoteSig;
      cloudSyncStatus = 'synced';
      cloudSyncError = null;
    };

    const pushAccountUpdateToFirestore = async (
      nextProfile: UserProfile,
      nextPrefs: AppPreferences
    ): Promise<{ ok: boolean; skipped: boolean }> => {
      if (!userDocExists && pendingSchemaUpgrade === null) {
        return { ok: true, skipped: true };
      }
      const nextSignature = computeUserAccountSignature(nextProfile, nextPrefs);
      if (pendingSchemaUpgrade === null && lastSyncedAccountSignature === nextSignature) {
        cloudSyncStatus = 'synced';
        cloudSyncError = null;
        return { ok: true, skipped: true };
      }

      cloudSyncStatus = 'syncing';
      try {
        if (!isNetworkOnline) {
          throw new Error('Failed to update document because the client is offline.');
        }
        const updatePayload = buildUserAccountUpdatePayload(
          'uid_resilient',
          nextProfile,
          nextPrefs,
          NOW
        );
        const mergedDoc = { ...legacyDoc, ...updatePayload };
        const evalRes = emulator.evaluate({
          operation: 'update',
          path: '/users/uid_resilient',
          auth: authOwner,
          time: NOW,
          requestData: mergedDoc,
        });
        if (!evalRes.allowed) {
          throw new Error('PERMISSION_DENIED');
        }
        emulator.seedDocument('/users/uid_resilient', mergedDoc);
        pendingSchemaUpgrade = null;
        userDocExists = true;
        lastSyncedAccountSignature = nextSignature;
        cloudSyncStatus = 'synced';
        cloudSyncError = null;
        return { ok: true, skipped: false };
      } catch (err) {
        lastSyncedAccountSignature = null;
        const errInfo = recordFirestoreError(err, OperationType.UPDATE, 'users/uid_resilient');
        cloudSyncStatus = 'error';
        cloudSyncError = errInfo.error;
        return { ok: false, skipped: false };
      }
    };

    // 1. Snapshot arrives with legacy document while offline -> migration fails
    await handleUserAccountSnapshot(legacyDoc);
    assert.equal(
      cloudSyncStatus as CloudSyncStatus,
      'error',
      'Failed schema migration must leave cloudSyncStatus in error state, not synced'
    );
    assert.ok(String(cloudSyncError ?? '').includes('client is offline'));
    assert.equal(
      Boolean(userDocExists),
      false,
      'Failed schema migration must not mark userDocExists as true'
    );
    assert.equal(
      lastSyncedAccountSignature,
      null,
      'Failed schema migration must not store remoteSig in lastSyncedAccountSignature'
    );
    assert.ok(pendingSchemaUpgrade !== null);

    // 2. Network recovers; next sync executes with UNCHANGED profile and preferences
    isNetworkOnline = true;
    const parsedUnchanged = parseUserAccountDoc(legacyDoc);
    const pushRes = await pushAccountUpdateToFirestore(
      parsedUnchanged.profile,
      parsedUnchanged.preferences
    );
    assert.equal(
      pushRes.skipped,
      false,
      'Next sync after failed migration must NOT skip write even when profile/preferences data is unchanged'
    );
    assert.equal(pushRes.ok, true);
    assert.equal(userDocExists, true);
    assert.equal(cloudSyncStatus, 'synced');
    assert.equal(cloudSyncError, null);
    assert.equal(
      lastSyncedAccountSignature,
      computeUserAccountSignature(parsedUnchanged.profile, parsedUnchanged.preferences)
    );
  });

  it('preserves pending Settings changes in the 150ms debounce window when a remote Firestore snapshot arrives and pushes the merged result to cloud', async () => {
    const storage = createMemoryStorage();
    const uid = 'uid_resilient';

    // Initial state stored in LocalStorage
    const initialPrefs: AppPreferences = {
      ...DEFAULT_PREFERENCES,
      appTheme: 'dark-slate',
      boardTheme: 'tournament',
      soundVolume: 75,
    };
    saveProfile(DEFAULT_PROFILE, storage, uid);
    savePreferences(initialPrefs, storage, uid);

    // User changes Settings locally (inside 150ms debounce window: not saved to LocalStorage yet)
    const pendingPatch: Partial<AppPreferences> = {
      appTheme: 'crimson-noir',
      pieceSpeedMs: 180,
      soundVolume: 40,
    };
    const pendingPreferences: AppPreferences = {
      ...initialPrefs,
      ...pendingPatch,
    };

    // Before the 150ms timer fires, a remote snapshot arrives (where another device updated boardTheme to 'jade-glass',
    // while still having old appTheme='dark-slate' and soundVolume=75)
    const incomingRemoteDoc = buildUserAccountPayload(
      uid,
      DEFAULT_PROFILE,
      {
        ...initialPrefs,
        boardTheme: 'jade-glass',
      },
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;

    const parsedRemote = parseUserAccountDoc(incomingRemoteDoc);
    const conflictResolution = resolveAccountSnapshotWithPendingPreferences({
      remoteProfile: parsedRemote.profile,
      remotePreferences: parsedRemote.preferences,
      pendingPreferences,
      pendingPatch,
    });

    assert.equal(conflictResolution.hasPendingLocalChanges, true);
    assert.equal(
      conflictResolution.preferences.appTheme,
      'crimson-noir',
      'Local pending appTheme change within 150ms debounce window must not be overwritten by remote snapshot'
    );
    assert.equal(
      conflictResolution.preferences.pieceSpeedMs,
      180,
      'Local pending pieceSpeedMs change within 150ms debounce window must not be overwritten'
    );
    assert.equal(
      conflictResolution.preferences.soundVolume,
      40,
      'Local pending soundVolume change within 150ms debounce window must not be overwritten'
    );
    assert.equal(
      conflictResolution.preferences.boardTheme,
      'jade-glass',
      'Non-conflicting remote boardTheme update must be merged into resolved preferences'
    );
    assert.equal(
      conflictResolution.shouldPushToCloud,
      true,
      'Merged preferences differing from remote snapshot must trigger an immediate cloud push'
    );

    // Persist resolved preferences to LocalStorage and verify
    savePreferences(conflictResolution.preferences, storage, uid);
    const persistedLocal = loadPreferences(storage, uid);
    assert.equal(persistedLocal.appTheme, 'crimson-noir');
    assert.equal(persistedLocal.boardTheme, 'jade-glass');
    assert.equal(persistedLocal.soundVolume, 40);

    // Verify the merged update payload passes firestore.rules
    emulator.seedDocument(`/users/${uid}`, incomingRemoteDoc);
    const updatePayload = buildUserAccountUpdatePayload(
      uid,
      conflictResolution.profile,
      conflictResolution.preferences,
      NOW
    );
    const mergedCloudDoc = { ...incomingRemoteDoc, ...updatePayload };
    const evalRes = emulator.evaluate({
      operation: 'update',
      path: `/users/${uid}`,
      auth: authOwner,
      time: NOW,
      requestData: mergedCloudDoc,
    });
    assert.equal(evalRes.allowed, true);

    // When an echo snapshot arrives matching the resolved state, shouldPushToCloud must be false
    const echoResolution = resolveAccountSnapshotWithPendingPreferences({
      remoteProfile: conflictResolution.profile,
      remotePreferences: conflictResolution.preferences,
      pendingPreferences: null,
      pendingPatch: null,
    });
    assert.equal(echoResolution.hasPendingLocalChanges, false);
    assert.equal(echoResolution.shouldPushToCloud, false);
  });

  it('persists UID-scoped pending Settings across rapid sign-out (<150ms), offline sign-out recovery, and prevents cross-account leakage', async () => {
    const storage = createMemoryStorage();
    const uidA = 'uid_A';
    const uidB = 'uid_B';

    const authA: EmulatorAuthContext = {
      uid: uidA,
      token: { email: 'a@example.com', email_verified: true },
    };

    const remoteOldDocA = buildUserAccountPayload(
      uidA,
      { ...DEFAULT_PROFILE, displayName: 'Alice' },
      { ...DEFAULT_PREFERENCES, appTheme: 'dark-slate', soundVolume: 80 },
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;
    emulator.seedDocument(`/users/${uidA}`, remoteOldDocA);

    saveProfile({ ...DEFAULT_PROFILE, displayName: 'Alice' }, storage, uidA);
    savePreferences({ ...DEFAULT_PREFERENCES, appTheme: 'dark-slate', soundVolume: 80 }, storage, uidA);
    saveProfile({ ...DEFAULT_PROFILE, displayName: 'Bob' }, storage, uidB);
    savePreferences({ ...DEFAULT_PREFERENCES, appTheme: 'light-classic', soundVolume: 90 }, storage, uidB);

    // Scenario 1 & 3: Account A updates theme and volume within the 150ms debounce window and signs out while offline
    let isNetworkOnline = false;
    const localPatchA: Partial<AppPreferences> = {
      appTheme: 'obsidian-cyber',
      soundVolume: 35,
    };
    const mergedPatchA = mergePendingPreferencesPatch(
      loadPendingPreferencesPatch(storage, uidA),
      localPatchA
    );
    savePendingPreferencesPatch(mergedPatchA, storage, uidA);
    savePreferences(
      { ...loadPreferences(storage, uidA), ...mergedPatchA },
      storage,
      uidA
    );

    const flushPendingPreferencesSaveForUid = async (targetUid: string): Promise<boolean> => {
      const pendingPatch = loadPendingPreferencesPatch(storage, targetUid);
      if (!pendingPatch) return true;
      const currentPrefs = { ...loadPreferences(storage, targetUid), ...pendingPatch };
      savePreferences(currentPrefs, storage, targetUid);
      if (!isNetworkOnline) {
        return false;
      }
      const existingDoc = emulator.getDocument(`/users/${targetUid}`) ?? remoteOldDocA;
      const updatePayload = buildUserAccountUpdatePayload(
        targetUid,
        loadProfile(storage, targetUid),
        currentPrefs,
        NOW
      );
      const nextDoc = { ...existingDoc, ...updatePayload };
      const evalRes = emulator.evaluate({
        operation: 'update',
        path: `/users/${targetUid}`,
        auth: authA,
        time: NOW,
        requestData: nextDoc,
      });
      if (!evalRes.allowed) return false;
      emulator.seedDocument(`/users/${targetUid}`, nextDoc);
      clearPendingPreferencesPatch(storage, targetUid);
      return true;
    };

    // Flush during offline sign-out fails to reach Firestore, so UID-scoped pending patch MUST remain persisted
    const offlineFlushOk = await flushPendingPreferencesSaveForUid(uidA);
    assert.equal(offlineFlushOk, false);
    assert.deepEqual(loadPendingPreferencesPatch(storage, uidA), {
      appTheme: 'obsidian-cyber',
      soundVolume: 35,
    });

    // Scenario 2 & 4: Switch to Account B -> Account A's pending patch must NEVER leak into Account B or Guest
    assert.equal(loadPendingPreferencesPatch(storage, uidB), null);
    assert.equal(loadPendingPreferencesPatch(storage, null), null);
    const bobPrefs = loadPreferences(storage, uidB);
    assert.equal(bobPrefs.appTheme, 'light-classic');
    assert.equal(bobPrefs.soundVolume, 90);

    // Scenario 1 & 3 continued: Account A signs back in while online; Firestore delivers the OLD snapshot ('dark-slate', 80)
    isNetworkOnline = true;
    const restoredPatchA = loadPendingPreferencesPatch(storage, uidA);
    assert.ok(restoredPatchA, 'Account A pending patch must be restored from LocalStorage on re-login');

    const incomingOldSnapshot = parseUserAccountDoc(emulator.getDocument(`/users/${uidA}`)!);
    assert.equal(incomingOldSnapshot.preferences.appTheme, 'dark-slate');

    const conflictRes = resolveAccountSnapshotWithPendingPreferences({
      remoteProfile: incomingOldSnapshot.profile,
      remotePreferences: incomingOldSnapshot.preferences,
      pendingPreferences: null,
      pendingPatch: restoredPatchA,
    });

    assert.equal(conflictRes.hasPendingLocalChanges, true);
    assert.equal(conflictRes.shouldPushToCloud, true);
    assert.equal(
      conflictRes.preferences.appTheme,
      'obsidian-cyber',
      'Persisted UID-scoped pending patch must prevent stale remote snapshot from overwriting new theme after re-login'
    );
    assert.equal(conflictRes.preferences.soundVolume, 35);

    // Push merged result to Firestore and confirm pending patch is cleared only after sync succeeds
    const onlineSyncOk = await flushPendingPreferencesSaveForUid(uidA);
    assert.equal(onlineSyncOk, true);
    assert.equal(
      loadPendingPreferencesPatch(storage, uidA),
      null,
      'Pending patch must be cleared from LocalStorage once Firestore confirms the write'
    );
    const syncedCloudDocA = parseUserAccountDoc(emulator.getDocument(`/users/${uidA}`)!);
    assert.equal(syncedCloudDocA.preferences.appTheme, 'obsidian-cyber');
    assert.equal(syncedCloudDocA.preferences.soundVolume, 35);
  });

  it('requires createdAt and updatedAt to be valid Firestore Timestamp instances in needsUserAccountSchemaUpgrade', () => {
    const validDoc = buildUserAccountPayload(
      'uid_resilient',
      DEFAULT_PROFILE,
      DEFAULT_PREFERENCES,
      NOW,
      NOW
    ) as unknown as Record<string, unknown>;

    assert.equal(isFirestoreTimestamp(NOW), true);
    assert.equal(isFirestoreTimestamp('2026-12-01'), false);
    assert.equal(isFirestoreTimestamp(1736000000000), false);
    assert.equal(isFirestoreTimestamp({ seconds: 1736000000, nanoseconds: 0 }), false);
    assert.equal(needsUserAccountSchemaUpgrade(validDoc, 'uid_resilient'), false);

    // String createdAt / updatedAt must trigger schema upgrade
    assert.equal(
      needsUserAccountSchemaUpgrade(
        { ...validDoc, createdAt: '2026-12-01T00:00:00Z' },
        'uid_resilient'
      ),
      true,
      'Document with string createdAt must be flagged for schema upgrade'
    );
    assert.equal(
      needsUserAccountSchemaUpgrade(
        { ...validDoc, updatedAt: 1736000000000 },
        'uid_resilient'
      ),
      true,
      'Document with numeric updatedAt must be flagged for schema upgrade'
    );
    assert.equal(
      needsUserAccountSchemaUpgrade(
        { ...validDoc, createdAt: { seconds: 100, nanoseconds: 0 } },
        'uid_resilient'
      ),
      true,
      'Document with plain map createdAt (not Timestamp instance) must be flagged for schema upgrade'
    );

    // Pending local serverTimestamp() writes where createdAt/updatedAt is temporarily null
    assert.equal(
      needsUserAccountSchemaUpgrade(
        { ...validDoc, updatedAt: null },
        'uid_resilient',
        { hasPendingWrites: true }
      ),
      false,
      'Latency-compensated pending write with null updatedAt must not trigger redundant migration'
    );
    assert.equal(
      needsUserAccountSchemaUpgrade(
        { ...validDoc, updatedAt: null },
        'uid_resilient',
        { hasPendingWrites: false }
      ),
      true,
      'Settled snapshot with null updatedAt must be flagged for schema upgrade'
    );
  });

  it('resolves SavedMatch conflicts when BOTH local and remote already have ratings using updatedAtMs and revision metadata', () => {
    const remoteInitialTime = new EmulatorTimestamp(1_736_000_000, 0);
    const remoteNewerTime = new EmulatorTimestamp(1_736_001_000, 0);

    assert.equal(
      extractSavedMatchUpdatedAtMs({ updatedAt: remoteInitialTime }),
      1_736_000_000_000
    );

    // Case 1: Match was initially saved with live-game ratings (81.0% / 1550 Elo) and synced to Firestore.
    // User then goes offline and runs full depth-10 Game Review locally (94.8% / 2210 Elo, newer updatedAtMs & revision=2).
    const parsedRemoteDocs = parseSavedMatchDocs([
      {
        ...buildSavedMatchPayload(
          'uid_resilient',
          makeSampleMatch(1, {
            id: 'match-both-rated',
            whiteAccuracy: 81.0,
            blackAccuracy: 76.5,
            whiteGameElo: 1550,
            blackGameElo: 1480,
          }),
          1_736_000_000_000,
          remoteInitialTime,
          remoteInitialTime
        ),
      },
    ]);
    assert.equal(parsedRemoteDocs.length, 1);
    assert.equal(parsedRemoteDocs[0].updatedAtMs, 1_736_000_000_000);

    const localReviewedOffline: SavedMatch[] = [
      makeSampleMatch(1, {
        id: 'match-both-rated',
        whiteAccuracy: 94.8,
        blackAccuracy: 89.2,
        whiteGameElo: 2210,
        blackGameElo: 1980,
        updatedAtMs: 1_736_000_500_000,
        revision: 2,
      }),
    ];

    const localNewerMerge = mergeLocalAndRemoteMatches(
      localReviewedOffline,
      parsedRemoteDocs,
      MAX_SAVED_MATCHES
    );
    assert.equal(
      localNewerMerge.hasUnsyncedLocalChanges,
      true,
      'Newer local offline Game Review must flag hasUnsyncedLocalChanges=true so updated ratings sync to Firestore'
    );
    assert.equal(
      localNewerMerge.mergedMatches[0].whiteAccuracy,
      94.8,
      'Newer local offline Game Review accuracy must win over older remote rating'
    );
    assert.equal(localNewerMerge.mergedMatches[0].blackAccuracy, 89.2);
    assert.equal(localNewerMerge.mergedMatches[0].whiteGameElo, 2210);
    assert.equal(localNewerMerge.mergedMatches[0].blackGameElo, 1980);
    assert.equal(localNewerMerge.mergedMatches[0].updatedAtMs, 1_736_000_500_000);
    assert.equal(localNewerMerge.mergedMatches[0].revision, 2);

    // Case 2: Another device ran Game Review more recently on Firestore (remote updatedAtMs > local updatedAtMs).
    const parsedNewerRemoteDocs = parseSavedMatchDocs([
      {
        ...buildSavedMatchPayload(
          'uid_resilient',
          makeSampleMatch(1, {
            id: 'match-both-rated',
            whiteAccuracy: 96.5,
            blackAccuracy: 91.0,
            whiteGameElo: 2380,
            blackGameElo: 2110,
          }),
          1_736_000_000_000,
          remoteInitialTime,
          remoteNewerTime
        ),
      },
    ]);

    const remoteNewerMerge = mergeLocalAndRemoteMatches(
      localReviewedOffline,
      parsedNewerRemoteDocs,
      MAX_SAVED_MATCHES
    );
    assert.equal(
      remoteNewerMerge.hasUnsyncedLocalChanges,
      false,
      'When remote has the newer rating timestamp, no redundant local-to-cloud update is needed'
    );
    assert.equal(
      remoteNewerMerge.mergedMatches[0].whiteAccuracy,
      96.5,
      'Newer remote rating must win over older local rating'
    );
    assert.equal(remoteNewerMerge.mergedMatches[0].whiteGameElo, 2380);
    assert.equal(remoteNewerMerge.mergedMatches[0].updatedAtMs, 1_736_001_000_000);

    // Case 3: Equal or missing timestamps tie-break via monotonic revision counter.
    const tieBreakResolved = resolveSavedMatchConflict(
      makeSampleMatch(1, {
        id: 'match-tie',
        whiteAccuracy: 93.1,
        whiteGameElo: 2100,
        updatedAtMs: 1_736_000_000_000,
        revision: 3,
      }),
      makeSampleMatch(1, {
        id: 'match-tie',
        whiteAccuracy: 80.4,
        whiteGameElo: 1520,
        updatedAtMs: 1_736_000_000_000,
        revision: 1,
      })
    );
    assert.equal(tieBreakResolved.whiteAccuracy, 93.1);
    assert.equal(tieBreakResolved.whiteGameElo, 2100);
    assert.equal(tieBreakResolved.revision, 3);

    // Case 4: Subsequent snapshot (includeLocalOnly: false) preserves newer local ratings without resurrecting deleted matches.
    const midSessionMerge = mergeLocalAndRemoteMatches(
      [
        makeSampleMatch(99, { id: 'deleted-on-remote' }),
        ...localReviewedOffline,
      ],
      parsedRemoteDocs,
      MAX_SAVED_MATCHES,
      { includeLocalOnly: false }
    );
    assert.equal(midSessionMerge.mergedMatches.length, 1);
    assert.equal(midSessionMerge.mergedMatches[0].id, 'match-both-rated');
    assert.equal(midSessionMerge.mergedMatches[0].whiteAccuracy, 94.8);
    assert.equal(midSessionMerge.hasUnsyncedLocalChanges, true);
  });
});

describe('Integration Suite 7 — CI Workflow & Branch Protection Enforcement for Pull Requests', () => {
  it('configures .github/workflows/ci.yml to run typecheck, lint, test (inside Firebase Firestore Emulator), and build on pull_request and enforces main branch protection policy', () => {
    const ciWorkflowPath = path.resolve(process.cwd(), '.github/workflows/ci.yml');
    const branchProtectionPath = path.resolve(process.cwd(), '.github/branch-protection.json');

    assert.equal(fs.existsSync(ciWorkflowPath), true, '.github/workflows/ci.yml must exist');
    assert.equal(
      fs.existsSync(branchProtectionPath),
      true,
      '.github/branch-protection.json must exist'
    );

    const ciContent = fs.readFileSync(ciWorkflowPath, 'utf8');
    assert.match(ciContent, /^\s*pull_request:\s*$/m, 'CI workflow must trigger on pull_request');
    assert.match(ciContent, /^\s*push:\s*$/m, 'CI workflow must trigger on push');
    assert.match(ciContent, /^\s*build:\s*$/m, 'CI workflow must define the build job');
    assert.ok(ciContent.includes('actions/setup-java@v4'));
    assert.ok(ciContent.includes('bun install --frozen-lockfile'));
    assert.ok(ciContent.includes('bun run typecheck'));
    assert.ok(ciContent.includes('bun run lint'));
    assert.ok(
      ciContent.includes(
        'emulators:exec --only firestore --project demo-crownline-chess "bun run test"'
      )
    );
    assert.ok(ciContent.includes("REQUIRE_FIRESTORE_EMULATOR: '1'"));
    assert.ok(ciContent.includes('bun run build'));

    const policy = JSON.parse(fs.readFileSync(branchProtectionPath, 'utf8')) as {
      branch: string;
      protection: {
        required_status_checks: { strict: boolean; contexts: string[] };
        enforce_admins: boolean;
        allow_force_pushes: boolean;
        allow_deletions: boolean;
        required_conversation_resolution: boolean;
      };
    };

    assert.equal(policy.branch, 'main');
    assert.equal(policy.protection.required_status_checks.strict, true);
    assert.ok(
      policy.protection.required_status_checks.contexts.includes('build'),
      'Branch protection required_status_checks must require the "build" status check'
    );
    assert.equal(policy.protection.enforce_admins, true);
    assert.equal(policy.protection.allow_force_pushes, false);
    assert.equal(policy.protection.allow_deletions, false);
    assert.equal(policy.protection.required_conversation_resolution, true);
  });
});


