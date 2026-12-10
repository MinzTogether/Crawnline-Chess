import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  clearGuestPartition,
  clearPendingPreferencesPatch,
  getGuestMigrationDecision,
  inspectGuestPartition,
  loadPendingPreferencesPatch,
  loadPreferences,
  loadPreferencesWithStatus,
  loadProfile,
  loadSavedMatches,
  MAX_SAVED_MATCHES,
  mergePendingPreferencesPatch,
  saveMatches,
  savePendingPreferencesPatch,
  savePreferences,
  saveProfile,
  setGuestMigrationDecision,
  type AppIconId,
  type AppPreferences,
  type SavedMatch,
  type StorageLoadStatus,
  type StorageWriteResult,
  type UserProfile,
} from '../types/preferences';
import {
  auth,
  createUserWithEmailAndPassword,
  db,
  getRedirectResult,
  googleProvider,
  onAuthStateChanged,
  OperationType,
  recordFirestoreError,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateFirebaseAuthProfile,
  type CloudOperationResult,
  type FirestoreErrorInfo,
  type User,
} from '../firebase/client';
import {
  buildSavedMatchPayload,
  buildUserAccountPayload,
  buildUserAccountUpdatePayload,
  computeSavedMatchSignature,
  computeUserAccountSignature,
  findExcessRemoteMatchIds,
  isFirestoreTimestamp,
  mergeGoogleIdentityIntoProfile,
  mergeLocalAndRemoteMatches,
  needsUserAccountSchemaUpgrade,
  parseSavedMatchDocs,
  parseUserAccountDoc,
  planSavedMatchesSync,
  resolveAccountSnapshotWithPendingPreferences,
} from '../firebase/userSync';
import { resolveAnimationTokens } from '../utils/animationConfig';
import { resolveAppIconId } from '../utils/appIconCatalog';
import { applyNativeAppIcon } from '../utils/nativeAppIcon';
import { syncBrowserFavicon } from '../components/AppIcons';
import {
  clearActiveAuthSession,
  invokeNativeAndroidGooglePicker,
  isNativeAndroidGooglePickerAvailable,
  loadActiveAuthSession,
  loadSavedAuthAccounts,
  removeSavedAuthAccount,
  saveActiveAuthSession,
  type PersistedAuthAccount,
} from '../utils/authSessionStorage';

export type CloudSyncStatus = 'local' | 'unverified' | 'syncing' | 'synced' | 'error';
export type AuthAccountSummary = Pick<User, 'uid' | 'email' | 'displayName' | 'photoURL'>;

export interface PendingGuestMigrationInfo {
  uid: string;
  hasCustomProfile: boolean;
  hasCustomPreferences: boolean;
  hasMatches: boolean;
  guestMatchCount: number;
  guestDisplayName: string;
}

function toSyntheticFirebaseUser(acc: PersistedAuthAccount): User {
  return {
    uid: acc.uid,
    email: acc.email,
    displayName: acc.displayName,
    photoURL: acc.photoURL,
    emailVerified: acc.emailVerified,
    isAnonymous: false,
    providerData: [{ providerId: acc.providerId } as User['providerData'][number]],
    getIdToken: async () => '',
    reload: async () => undefined,
  } as unknown as User;
}

export function usePreferencesController() {
  const initialPrefsStatusRef = useRef<StorageLoadStatus>('ok');
  const initialPersistedAccount = loadActiveAuthSession();
  const initialUid = auth.currentUser?.uid ?? initialPersistedAccount?.uid ?? null;
  const [preferences, setPreferences] = useState<AppPreferences>(() => {
    const loaded = loadPreferencesWithStatus(undefined, initialUid);
    initialPrefsStatusRef.current = loaded.status;
    const initialPatch = loadPendingPreferencesPatch(undefined, initialUid);
    return initialPatch ? { ...loaded.data, ...initialPatch } : loaded.data;
  });
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile(undefined, initialUid));
  const [savedMatches, setSavedMatches] = useState<SavedMatch[]>(() =>
    loadSavedMatches(undefined, initialUid)
  );

  const [authUser, setAuthUser] = useState<User | null>(
    () =>
      auth.currentUser ??
      (initialPersistedAccount ? toSyntheticFirebaseUser(initialPersistedAccount) : null)
  );
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(() =>
    Boolean(
      auth.currentUser
        ? auth.currentUser.emailVerified
        : initialPersistedAccount?.emailVerified
    )
  );
  const [liveFirebaseUid, setLiveFirebaseUid] = useState<string | null>(
    () => auth.currentUser?.uid ?? null
  );
  const [savedGoogleAccounts, setSavedGoogleAccounts] = useState<PersistedAuthAccount[]>(() =>
    loadSavedAuthAccounts().filter((a) => a.providerId !== 'password')
  );
  const [isGooglePickerOpen, setIsGooglePickerOpen] = useState<boolean>(false);
  const [verificationEmailSent, setVerificationEmailSent] = useState<boolean>(false);
  const [pendingGuestMigration, setPendingGuestMigration] =
    useState<PendingGuestMigrationInfo | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(initialPersistedAccount));
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(() => {
    if (!auth.currentUser && !initialPersistedAccount) return 'local';
    const verified = auth.currentUser
      ? auth.currentUser.emailVerified
      : initialPersistedAccount?.emailVerified;
    return verified ? 'synced' : 'unverified';
  });
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const prefsMountedRef = useRef(false);
  const matchesMountedRef = useRef(false);
  const preferencesRef = useRef<AppPreferences>(preferences);
  preferencesRef.current = preferences;
  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;
  const savedMatchesRef = useRef<SavedMatch[]>(savedMatches);
  savedMatchesRef.current = savedMatches;

  const persistedSessionRef = useRef<PersistedAuthAccount | null>(initialPersistedAccount);
  const authUserRef = useRef<User | null>(authUser);
  authUserRef.current = authUser;
  const activePartitionUidRef = useRef<string | null>(initialUid);
  const switchingPartitionRef = useRef<boolean>(false);
  const userDocExistsRef = useRef<boolean>(false);
  const pendingSchemaUpgradeRef = useRef<{
    hasUidAndCreatedAt: boolean;
    createdAt: unknown;
  } | null>(null);
  const remoteApplyingAccountRef = useRef<boolean>(false);
  const remoteApplyingMatchesRef = useRef<boolean>(false);
  const lastSyncedAccountSignatureRef = useRef<string | null>(null);
  const remoteMatchSignaturesRef = useRef<Map<string, string>>(new Map());
  const remoteMatchSortOrdersRef = useRef<Map<string, number>>(new Map());
  const initialMatchesSeededForUidRef = useRef<string | null>(null);
  const initialMatchesSyncedToCloudForUidRef = useRef<string | null>(null);
  const matchesSnapshotReadyForUidRef = useRef<string | null>(null);
  const authSessionEpochRef = useRef<number>(0);

  const lastSyncedAppIconRef = useRef<AppIconId | null>(null);
  const pendingPrefsSaveRef = useRef<AppPreferences | null>(null);
  const pendingPrefsPatchRef = useRef<Partial<AppPreferences> | null>(
    loadPendingPreferencesPatch(undefined, initialUid)
  );
  const prefsSaveTimerRef = useRef<number | null>(null);

  const reportCloudFailure = useCallback(
    (
      error: unknown,
      operationType: OperationType,
      path: string | null,
      isStale = false
    ): FirestoreErrorInfo => {
      const errInfo = recordFirestoreError(error, operationType, path);
      if (!isStale) {
        setCloudSyncStatus('error');
        setCloudSyncError(errInfo.error);
      }
      return errInfo;
    },
    []
  );

  const evaluateGuestMigrationPrompt = useCallback((uid: string | null) => {
    if (!uid) {
      setPendingGuestMigration(null);
      return;
    }
    const decision = getGuestMigrationDecision(uid);
    if (decision !== null) {
      setPendingGuestMigration(null);
      return;
    }
    const guestSnap = inspectGuestPartition();
    if (!guestSnap.hasAnyGuestData) {
      setPendingGuestMigration(null);
      return;
    }
    setPendingGuestMigration({
      uid,
      hasCustomProfile: guestSnap.hasCustomProfile,
      hasCustomPreferences: guestSnap.hasCustomPreferences,
      hasMatches: guestSnap.hasMatches,
      guestMatchCount: guestSnap.guestMatches.length,
      guestDisplayName: guestSnap.guestProfile.displayName,
    });
  }, []);

  const switchActiveStoragePartition = useCallback(
    (nextUid: string | null) => {
      const prevUid = activePartitionUidRef.current;
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
      if (pendingPrefsSaveRef.current) {
        const toSave = pendingPrefsSaveRef.current;
        pendingPrefsSaveRef.current = null;
        savePreferences(toSave, undefined, prevUid);
      }
      if (pendingPrefsPatchRef.current) {
        const mergedPrevPatch = mergePendingPreferencesPatch(
          loadPendingPreferencesPatch(undefined, prevUid),
          pendingPrefsPatchRef.current
        );
        savePendingPreferencesPatch(mergedPrevPatch, undefined, prevUid);
      }

      activePartitionUidRef.current = nextUid;
      switchingPartitionRef.current = true;

      const restoredNextPatch = loadPendingPreferencesPatch(undefined, nextUid);
      pendingPrefsPatchRef.current = restoredNextPatch;

      const basePartitionPrefs = loadPreferences(undefined, nextUid);
      const partitionPrefs = restoredNextPatch
        ? { ...basePartitionPrefs, ...restoredNextPatch }
        : basePartitionPrefs;
      const partitionProfile = loadProfile(undefined, nextUid);
      const partitionMatches = loadSavedMatches(undefined, nextUid);

      preferencesRef.current = partitionPrefs;
      profileRef.current = partitionProfile;
      savedMatchesRef.current = partitionMatches;

      setPreferences(partitionPrefs);
      setProfile(partitionProfile);
      setSavedMatches(partitionMatches);

      window.setTimeout(() => {
        switchingPartitionRef.current = false;
      }, 0);

      evaluateGuestMigrationPrompt(nextUid);
    },
    [evaluateGuestMigrationPrompt]
  );

  const pushAccountUpdateToFirestore = useCallback(
    async (nextProfile: UserProfile, nextPrefs: AppPreferences): Promise<CloudOperationResult> => {
      const currentUser = authUserRef.current;
      const pendingUpgrade = pendingSchemaUpgradeRef.current;
      if (
        !currentUser ||
        !currentUser.emailVerified ||
        (!userDocExistsRef.current && pendingUpgrade === null)
      ) {
        return { ok: true, error: null };
      }
      if (!auth.currentUser || auth.currentUser.uid !== currentUser.uid) {
        setCloudSyncStatus('synced');
        return { ok: true, error: null };
      }
      const sessionEpoch = authSessionEpochRef.current;
      const uid = currentUser.uid;
      const nextSignature = computeUserAccountSignature(nextProfile, nextPrefs);
      if (pendingUpgrade === null && lastSyncedAccountSignatureRef.current === nextSignature) {
        pendingPrefsPatchRef.current = null;
        clearPendingPreferencesPatch(undefined, uid);
        if (authSessionEpochRef.current === sessionEpoch && authUserRef.current?.uid === uid) {
          setCloudSyncStatus('synced');
          setCloudSyncError(null);
        }
        return { ok: true, error: null };
      }

      const userPath = `users/${uid}`;
      const patchSnapshotBeforeWrite = pendingPrefsPatchRef.current;
      setCloudSyncStatus('syncing');
      try {
        if (pendingUpgrade !== null && !pendingUpgrade.hasUidAndCreatedAt) {
          const validCreatedAt = isFirestoreTimestamp(pendingUpgrade.createdAt)
            ? pendingUpgrade.createdAt
            : serverTimestamp();
          const fullPayload = buildUserAccountPayload(
            uid,
            nextProfile,
            nextPrefs,
            validCreatedAt,
            serverTimestamp()
          );
          await setDoc(doc(db, 'users', uid), fullPayload);
        } else {
          const updatePayload = buildUserAccountUpdatePayload(
            uid,
            nextProfile,
            nextPrefs,
            serverTimestamp()
          );
          await updateDoc(doc(db, 'users', uid), updatePayload);
        }
        if (authSessionEpochRef.current === sessionEpoch && authUserRef.current?.uid === uid) {
          pendingSchemaUpgradeRef.current = null;
          userDocExistsRef.current = true;
          lastSyncedAccountSignatureRef.current = nextSignature;
          if (pendingPrefsPatchRef.current === patchSnapshotBeforeWrite) {
            pendingPrefsPatchRef.current = null;
            clearPendingPreferencesPatch(undefined, uid);
          }
          setCloudSyncStatus('synced');
          setCloudSyncError(null);
        }
        return { ok: true, error: null };
      } catch (error) {
        lastSyncedAccountSignatureRef.current = null;
        const isStale =
          authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid;
        const errInfo = reportCloudFailure(error, OperationType.UPDATE, userPath, isStale);
        return { ok: false, error: errInfo };
      }
    },
    [reportCloudFailure]
  );

  const syncMatchesListToFirestore = useCallback(
    async (uid: string, matches: SavedMatch[]): Promise<CloudOperationResult> => {
      const currentUser = authUserRef.current;
      if (!currentUser || currentUser.uid !== uid || !currentUser.emailVerified) {
        return { ok: true, error: null };
      }
      if (!auth.currentUser || auth.currentUser.uid !== uid) {
        setCloudSyncStatus('synced');
        return { ok: true, error: null };
      }
      if (!userDocExistsRef.current) {
        return { ok: true, error: null };
      }

      const sessionEpoch = authSessionEpochRef.current;
      const plan = planSavedMatchesSync(
        matches,
        remoteMatchSignaturesRef.current,
        Date.now(),
        MAX_SAVED_MATCHES,
        remoteMatchSortOrdersRef.current
      );

      if (
        plan.toCreate.length === 0 &&
        plan.toUpdate.length === 0 &&
        plan.toDelete.length === 0
      ) {
        return { ok: true, error: null };
      }

      setCloudSyncStatus('syncing');
      let lastError: FirestoreErrorInfo | null = null;

      for (const item of plan.toCreate) {
        if (authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid) {
          return { ok: true, error: null };
        }
        const matchPath = `users/${uid}/matches/${item.matchId}`;
        const fullPayload = buildSavedMatchPayload(
          uid,
          item.match,
          item.sortOrder,
          serverTimestamp(),
          serverTimestamp()
        );
        try {
          await setDoc(doc(db, 'users', uid, 'matches', item.matchId), fullPayload);
          remoteMatchSignaturesRef.current.set(item.matchId, item.signature);
          remoteMatchSortOrdersRef.current.set(item.matchId, fullPayload.sortOrder);
        } catch (error) {
          const isStale =
            authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid;
          lastError = reportCloudFailure(error, OperationType.CREATE, matchPath, isStale);
        }
      }

      for (const item of plan.toUpdate) {
        if (authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid) {
          return { ok: true, error: null };
        }
        const matchPath = `users/${uid}/matches/${item.matchId}`;
        const preservedSortOrder =
          remoteMatchSortOrdersRef.current.get(item.matchId) ?? item.sortOrder;
        const fullPayload = buildSavedMatchPayload(
          uid,
          item.match,
          preservedSortOrder,
          serverTimestamp(),
          serverTimestamp()
        );
        const {
          uid: _uid,
          id: _id,
          createdAt: _createdAt,
          ...updateFields
        } = fullPayload;
        void _uid;
        void _id;
        void _createdAt;
        try {
          await updateDoc(doc(db, 'users', uid, 'matches', item.matchId), updateFields);
          remoteMatchSignaturesRef.current.set(item.matchId, item.signature);
          remoteMatchSortOrdersRef.current.set(item.matchId, fullPayload.sortOrder);
        } catch (error) {
          const isStale =
            authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid;
          lastError = reportCloudFailure(error, OperationType.UPDATE, matchPath, isStale);
        }
      }

      for (const remoteId of plan.toDelete) {
        if (authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid) {
          return { ok: true, error: null };
        }
        const matchPath = `users/${uid}/matches/${remoteId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'matches', remoteId));
          remoteMatchSignaturesRef.current.delete(remoteId);
          remoteMatchSortOrdersRef.current.delete(remoteId);
        } catch (error) {
          const isStale =
            authSessionEpochRef.current !== sessionEpoch || authUserRef.current?.uid !== uid;
          lastError = reportCloudFailure(error, OperationType.DELETE, matchPath, isStale);
        }
      }

      if (authSessionEpochRef.current === sessionEpoch && authUserRef.current?.uid === uid) {
        if (!lastError) {
          setCloudSyncStatus('synced');
          setCloudSyncError(null);
        }
      }

      return { ok: lastError === null, error: lastError };
    },
    [reportCloudFailure]
  );

  const applyPersistedAccountSignIn = useCallback(
    (account: PersistedAuthAccount) => {
      const saved = saveActiveAuthSession({
        ...account,
        emailVerified: true,
        lastSignedInAt: Date.now(),
      });
      persistedSessionRef.current = saved;
      setSavedGoogleAccounts(
        loadSavedAuthAccounts().filter((a) => a.providerId !== 'password')
      );

      const prevUid = activePartitionUidRef.current;
      const nextUid = saved.uid;
      const syntheticUser = toSyntheticFirebaseUser(saved);

      authUserRef.current = syntheticUser;
      setAuthUser(syntheticUser);
      setIsEmailVerified(saved.emailVerified);
      setAuthReady(true);

      if (prevUid !== nextUid) {
        authSessionEpochRef.current += 1;
        userDocExistsRef.current = false;
        pendingSchemaUpgradeRef.current = null;
        lastSyncedAccountSignatureRef.current = null;
        remoteMatchSignaturesRef.current.clear();
        remoteMatchSortOrdersRef.current.clear();
        initialMatchesSeededForUidRef.current = null;
        initialMatchesSyncedToCloudForUidRef.current = null;
        matchesSnapshotReadyForUidRef.current = null;
        setCloudSyncError(null);
        switchActiveStoragePartition(nextUid);
      } else {
        evaluateGuestMigrationPrompt(nextUid);
      }

      const partitionProfile = loadProfile(undefined, nextUid);
      const mergedProfile = mergeGoogleIdentityIntoProfile(
        partitionProfile,
        saved.displayName,
        saved.photoURL
      );
      if (
        mergedProfile.displayName !== partitionProfile.displayName ||
        mergedProfile.avatarImage !== partitionProfile.avatarImage
      ) {
        profileRef.current = mergedProfile;
        saveProfile(mergedProfile, undefined, nextUid);
        setProfile(mergedProfile);
      }

      setCloudSyncError(null);
      setCloudSyncStatus(saved.emailVerified ? 'synced' : 'unverified');
    },
    [evaluateGuestMigrationPrompt, switchActiveStoragePartition]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setLiveFirebaseUid(user?.uid ?? null);
      if (user) {
        const providerId = user.providerData?.some((p) => p?.providerId === 'password')
          ? 'password'
          : 'google.com';
        const persisted = saveActiveAuthSession({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          emailVerified: Boolean(user.emailVerified),
          providerId,
          lastSignedInAt: Date.now(),
        });
        persistedSessionRef.current = persisted;
        setSavedGoogleAccounts(
          loadSavedAuthAccounts().filter((a) => a.providerId !== 'password')
        );

        const prevUid = activePartitionUidRef.current;
        const nextUid = user.uid;

        authUserRef.current = user;
        setAuthUser(user);
        setIsEmailVerified(Boolean(user.emailVerified));
        setAuthReady(true);

        if (prevUid !== nextUid) {
          authSessionEpochRef.current += 1;
          userDocExistsRef.current = false;
          pendingSchemaUpgradeRef.current = null;
          lastSyncedAccountSignatureRef.current = null;
          remoteMatchSignaturesRef.current.clear();
          remoteMatchSortOrdersRef.current.clear();
          initialMatchesSeededForUidRef.current = null;
          initialMatchesSyncedToCloudForUidRef.current = null;
          matchesSnapshotReadyForUidRef.current = null;
          setCloudSyncError(null);
          switchActiveStoragePartition(nextUid);
        } else {
          evaluateGuestMigrationPrompt(nextUid);
        }

        if (!user.emailVerified) {
          setCloudSyncStatus('unverified');
        }
        return;
      }

      const fallbackPersisted = persistedSessionRef.current ?? loadActiveAuthSession();
      if (fallbackPersisted) {
        persistedSessionRef.current = fallbackPersisted;
        const prevUid = activePartitionUidRef.current;
        const nextUid = fallbackPersisted.uid;
        const syntheticUser = toSyntheticFirebaseUser(fallbackPersisted);
        authUserRef.current = syntheticUser;
        setAuthUser(syntheticUser);
        setIsEmailVerified(fallbackPersisted.emailVerified);
        setAuthReady(true);

        if (prevUid !== nextUid) {
          authSessionEpochRef.current += 1;
          userDocExistsRef.current = false;
          pendingSchemaUpgradeRef.current = null;
          lastSyncedAccountSignatureRef.current = null;
          remoteMatchSignaturesRef.current.clear();
          remoteMatchSortOrdersRef.current.clear();
          initialMatchesSeededForUidRef.current = null;
          initialMatchesSyncedToCloudForUidRef.current = null;
          matchesSnapshotReadyForUidRef.current = null;
          setCloudSyncError(null);
          switchActiveStoragePartition(nextUid);
        } else {
          evaluateGuestMigrationPrompt(nextUid);
        }
        setCloudSyncError(null);
        setCloudSyncStatus(fallbackPersisted.emailVerified ? 'synced' : 'unverified');
        return;
      }

      const prevUid = activePartitionUidRef.current;
      authUserRef.current = null;
      setAuthUser(null);
      setIsEmailVerified(false);
      setAuthReady(true);

      if (prevUid !== null) {
        authSessionEpochRef.current += 1;
        switchActiveStoragePartition(null);
      } else {
        evaluateGuestMigrationPrompt(null);
      }

      userDocExistsRef.current = false;
      pendingSchemaUpgradeRef.current = null;
      lastSyncedAccountSignatureRef.current = null;
      remoteMatchSignaturesRef.current.clear();
      remoteMatchSortOrdersRef.current.clear();
      initialMatchesSeededForUidRef.current = null;
      initialMatchesSyncedToCloudForUidRef.current = null;
      matchesSnapshotReadyForUidRef.current = null;
      setVerificationEmailSent(false);
      setCloudSyncError(null);
      setCloudSyncStatus('local');
    });

    const electronBridge = typeof window !== 'undefined' ? window.crownlineElectron : undefined;
    if (
      !persistedSessionRef.current &&
      electronBridge &&
      typeof electronBridge.getAuthSession === 'function'
    ) {
      Promise.resolve(electronBridge.getAuthSession())
        .then((electronAccount) => {
          if (electronAccount && !authUserRef.current && !persistedSessionRef.current) {
            applyPersistedAccountSignIn(electronAccount);
          }
        })
        .catch(() => {});
    }

    void getRedirectResult(auth).catch((err: unknown) => {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code &&
        code !== 'auth/popup-closed-by-user' &&
        code !== 'auth/cancelled-popup-request'
      ) {
        setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
      }
    });

    return () => unsubscribe();
  }, [applyPersistedAccountSignIn, evaluateGuestMigrationPrompt, switchActiveStoragePartition]);

  useEffect(() => {
    if (!authReady || !authUser || isEmailVerified) {
      return;
    }

    let checking = false;
    const handleVisibilityOrFocus = () => {
      if (checking) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const currentUser = auth.currentUser;
      if (!currentUser || currentUser.emailVerified) return;
      checking = true;
      void (async () => {
        try {
          await reload(currentUser);
          await currentUser.getIdToken(true);
          const updatedUser = auth.currentUser ?? currentUser;
          if (updatedUser.emailVerified) {
            authUserRef.current = updatedUser;
            setAuthUser(updatedUser);
            setIsEmailVerified(true);
            setVerificationEmailSent(false);
          }
        } catch {
          // Ignore background focus refresh failures; explicit button reports errors
        } finally {
          checking = false;
        }
      })();
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [authReady, authUser, isEmailVerified]);

  useEffect(() => {
    if (!authReady || !authUser) {
      return;
    }

    if (!isEmailVerified) {
      setCloudSyncStatus('unverified');
      return;
    }

    if (liveFirebaseUid !== authUser.uid) {
      setCloudSyncStatus('synced');
      return;
    }

    const uid = authUser.uid;
    const sessionEpoch = authSessionEpochRef.current;
    const userPath = `users/${uid}`;
    const matchesPath = `users/${uid}/matches`;
    let unmounted = false;
    let seedingAccount = false;

    setCloudSyncStatus('syncing');

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snapshot) => {
        void (async () => {
          if (unmounted || authSessionEpochRef.current !== sessionEpoch) return;
          if (seedingAccount) return;

          if (!snapshot.exists()) {
            seedingAccount = true;
            try {
              if (prefsSaveTimerRef.current !== null) {
                window.clearTimeout(prefsSaveTimerRef.current);
                prefsSaveTimerRef.current = null;
              }
              const pendingSeedPrefs = pendingPrefsSaveRef.current;
              const pendingSeedPatch = mergePendingPreferencesPatch(
                loadPendingPreferencesPatch(undefined, uid),
                pendingPrefsPatchRef.current
              );
              pendingPrefsPatchRef.current = pendingSeedPatch;
              pendingPrefsSaveRef.current = null;

              const uidPartitionProfile = loadProfile(undefined, uid);
              const uidPartitionPrefs = loadPreferences(undefined, uid);
              const mergedProfile = mergeGoogleIdentityIntoProfile(
                uidPartitionProfile,
                authUser.displayName,
                authUser.photoURL
              );
              const seedResolution = resolveAccountSnapshotWithPendingPreferences({
                remoteProfile: mergedProfile,
                remotePreferences: uidPartitionPrefs,
                pendingPreferences: pendingSeedPrefs,
                pendingPatch: pendingSeedPatch,
              });
              const effectiveSeedPrefs = seedResolution.preferences;

              profileRef.current = mergedProfile;
              preferencesRef.current = effectiveSeedPrefs;
              saveProfile(mergedProfile, undefined, uid);
              savePreferences(effectiveSeedPrefs, undefined, uid);
              setProfile(mergedProfile);
              setPreferences(effectiveSeedPrefs);

              const initialPayload = buildUserAccountPayload(
                uid,
                mergedProfile,
                effectiveSeedPrefs,
                serverTimestamp(),
                serverTimestamp()
              );
              await setDoc(doc(db, 'users', uid), initialPayload);
              if (unmounted || authSessionEpochRef.current !== sessionEpoch) return;
              pendingSchemaUpgradeRef.current = null;
              lastSyncedAccountSignatureRef.current = computeUserAccountSignature(
                mergedProfile,
                effectiveSeedPrefs
              );
              userDocExistsRef.current = true;
              if (pendingPrefsPatchRef.current === pendingSeedPatch) {
                pendingPrefsPatchRef.current = null;
                clearPendingPreferencesPatch(undefined, uid);
              }
              if (pendingPrefsPatchRef.current !== null) {
                await pushAccountUpdateToFirestore(profileRef.current, preferencesRef.current);
              } else {
                setCloudSyncStatus('synced');
                setCloudSyncError(null);
              }
              if (
                matchesSnapshotReadyForUidRef.current === uid &&
                initialMatchesSyncedToCloudForUidRef.current !== uid
              ) {
                initialMatchesSyncedToCloudForUidRef.current = uid;
                if (savedMatchesRef.current.length > 0) {
                  await syncMatchesListToFirestore(uid, savedMatchesRef.current);
                }
              }
            } catch (error) {
              userDocExistsRef.current = false;
              lastSyncedAccountSignatureRef.current = null;
              reportCloudFailure(
                error,
                OperationType.CREATE,
                userPath,
                unmounted || authSessionEpochRef.current !== sessionEpoch
              );
            } finally {
              seedingAccount = false;
            }
            return;
          }

          const rawData = snapshot.data() as Record<string, unknown>;
          const parsed = parseUserAccountDoc(rawData);
          const remoteSig = computeUserAccountSignature(parsed.profile, parsed.preferences);

          if (
            needsUserAccountSchemaUpgrade(rawData, uid, {
              hasPendingWrites: snapshot.metadata.hasPendingWrites,
            })
          ) {
            const hasUidAndCreatedAt =
              typeof rawData.uid === 'string' &&
              rawData.uid === uid.trim().slice(0, 128) &&
              isFirestoreTimestamp(rawData.createdAt);
            seedingAccount = true;
            try {
              if (hasUidAndCreatedAt) {
                const upgradePayload = buildUserAccountUpdatePayload(
                  uid,
                  parsed.profile,
                  parsed.preferences,
                  serverTimestamp()
                );
                await updateDoc(doc(db, 'users', uid), upgradePayload);
              } else {
                const validCreatedAt = isFirestoreTimestamp(rawData.createdAt)
                  ? rawData.createdAt
                  : serverTimestamp();
                const fullUpgradePayload = buildUserAccountPayload(
                  uid,
                  parsed.profile,
                  parsed.preferences,
                  validCreatedAt,
                  serverTimestamp()
                );
                await setDoc(doc(db, 'users', uid), fullUpgradePayload);
              }
              pendingSchemaUpgradeRef.current = null;
            } catch (error) {
              userDocExistsRef.current = false;
              lastSyncedAccountSignatureRef.current = null;
              pendingSchemaUpgradeRef.current = {
                hasUidAndCreatedAt,
                createdAt: isFirestoreTimestamp(rawData.createdAt) ? rawData.createdAt : null,
              };
              reportCloudFailure(
                error,
                OperationType.UPDATE,
                userPath,
                unmounted || authSessionEpochRef.current !== sessionEpoch
              );
              return;
            } finally {
              seedingAccount = false;
            }
            if (unmounted || authSessionEpochRef.current !== sessionEpoch) return;
          } else {
            pendingSchemaUpgradeRef.current = null;
          }

          userDocExistsRef.current = true;
          lastSyncedAccountSignatureRef.current = remoteSig;

          if (prefsSaveTimerRef.current !== null) {
            window.clearTimeout(prefsSaveTimerRef.current);
            prefsSaveTimerRef.current = null;
          }
          const pendingPrefsToResolve = pendingPrefsSaveRef.current;
          const pendingPatchToResolve = mergePendingPreferencesPatch(
            loadPendingPreferencesPatch(undefined, uid),
            pendingPrefsPatchRef.current
          );
          pendingPrefsPatchRef.current = pendingPatchToResolve;
          pendingPrefsSaveRef.current = null;

          const conflictResolution = resolveAccountSnapshotWithPendingPreferences({
            remoteProfile: parsed.profile,
            remotePreferences: parsed.preferences,
            pendingPreferences: pendingPrefsToResolve,
            pendingPatch: pendingPatchToResolve,
          });

          const currentLocalSig = computeUserAccountSignature(
            profileRef.current,
            preferencesRef.current
          );
          saveProfile(conflictResolution.profile, undefined, uid);
          savePreferences(conflictResolution.preferences, undefined, uid);

          if (currentLocalSig !== conflictResolution.resolvedSignature) {
            remoteApplyingAccountRef.current = true;
            profileRef.current = conflictResolution.profile;
            preferencesRef.current = conflictResolution.preferences;
            setProfile(conflictResolution.profile);
            setPreferences(conflictResolution.preferences);
            window.setTimeout(() => {
              remoteApplyingAccountRef.current = false;
            }, 0);
          }

          if (conflictResolution.shouldPushToCloud) {
            await pushAccountUpdateToFirestore(
              conflictResolution.profile,
              conflictResolution.preferences
            );
          } else {
            if (pendingPrefsPatchRef.current === pendingPatchToResolve) {
              pendingPrefsPatchRef.current = null;
              clearPendingPreferencesPatch(undefined, uid);
            }
            setCloudSyncStatus('synced');
            setCloudSyncError(null);
          }

          if (
            matchesSnapshotReadyForUidRef.current === uid &&
            initialMatchesSyncedToCloudForUidRef.current !== uid
          ) {
            initialMatchesSyncedToCloudForUidRef.current = uid;
            if (savedMatchesRef.current.length > 0) {
              await syncMatchesListToFirestore(uid, savedMatchesRef.current);
            }
          }
        })();
      },
      (error) => {
        reportCloudFailure(
          error,
          OperationType.GET,
          userPath,
          unmounted || authSessionEpochRef.current !== sessionEpoch
        );
      }
    );

    const matchesQuery = query(
      collection(db, 'users', uid, 'matches'),
      where('uid', '==', uid),
      limit(MAX_SAVED_MATCHES * 2)
    );

    const unsubMatches = onSnapshot(
      matchesQuery,
      (snapshot) => {
        void (async () => {
          if (unmounted || authSessionEpochRef.current !== sessionEpoch) return;
          matchesSnapshotReadyForUidRef.current = uid;
          const isInitialSnapshot = initialMatchesSeededForUidRef.current !== uid;
          initialMatchesSeededForUidRef.current = uid;

          if (snapshot.empty) {
            remoteMatchSignaturesRef.current.clear();
            remoteMatchSortOrdersRef.current.clear();
            const uidMatches = loadSavedMatches(undefined, uid);
            if (
              userDocExistsRef.current &&
              initialMatchesSyncedToCloudForUidRef.current !== uid
            ) {
              initialMatchesSyncedToCloudForUidRef.current = uid;
              if (uidMatches.length > 0) {
                await syncMatchesListToFirestore(uid, uidMatches);
              }
            }
            return;
          }

          const rawDocs: Array<Record<string, unknown>> = [];
          const nextSigs = new Map<string, string>();
          const nextSortOrders = new Map<string, number>();
          for (const docSnap of snapshot.docs) {
            const data = docSnap.data() as Record<string, unknown>;
            const matchId = typeof data.id === 'string' && data.id.trim() ? data.id : docSnap.id;
            const docWithId = { ...data, id: matchId };
            rawDocs.push(docWithId);
            nextSigs.set(matchId, computeSavedMatchSignature(docWithId));
            if (typeof data.sortOrder === 'number' && Number.isFinite(data.sortOrder)) {
              nextSortOrders.set(matchId, data.sortOrder);
            }
          }

          if (userDocExistsRef.current) {
            const excessRemoteIds = findExcessRemoteMatchIds(rawDocs, MAX_SAVED_MATCHES);
            for (const excessId of excessRemoteIds) {
              nextSigs.delete(excessId);
              nextSortOrders.delete(excessId);
              try {
                await deleteDoc(doc(db, 'users', uid, 'matches', excessId));
              } catch (error) {
                reportCloudFailure(
                  error,
                  OperationType.DELETE,
                  `users/${uid}/matches/${excessId}`,
                  unmounted || authSessionEpochRef.current !== sessionEpoch
                );
              }
            }
          }

          if (unmounted || authSessionEpochRef.current !== sessionEpoch) return;
          remoteMatchSignaturesRef.current = nextSigs;
          remoteMatchSortOrdersRef.current = nextSortOrders;

          const parsedRemoteMatches = parseSavedMatchDocs(rawDocs);
          let nextMatches = parsedRemoteMatches;
          let shouldPushMergedDiff = false;

          const localUidMatches = isInitialSnapshot
            ? loadSavedMatches(undefined, uid)
            : savedMatchesRef.current;
          if (localUidMatches.length > 0) {
            const merged = mergeLocalAndRemoteMatches(
              localUidMatches,
              parsedRemoteMatches,
              MAX_SAVED_MATCHES,
              { includeLocalOnly: isInitialSnapshot }
            );
            nextMatches = merged.mergedMatches;
            shouldPushMergedDiff = merged.hasUnsyncedLocalChanges;
          }

          remoteApplyingMatchesRef.current = true;
          savedMatchesRef.current = nextMatches;
          saveMatches(nextMatches, undefined, uid);
          setSavedMatches(nextMatches);
          window.setTimeout(() => {
            remoteApplyingMatchesRef.current = false;
          }, 0);

          if (userDocExistsRef.current) {
            if (initialMatchesSyncedToCloudForUidRef.current !== uid) {
              initialMatchesSyncedToCloudForUidRef.current = uid;
              if (shouldPushMergedDiff) {
                await syncMatchesListToFirestore(uid, nextMatches);
              }
            } else if (shouldPushMergedDiff) {
              await syncMatchesListToFirestore(uid, nextMatches);
            }
          }
        })();
      },
      (error) => {
        reportCloudFailure(
          error,
          OperationType.LIST,
          matchesPath,
          unmounted || authSessionEpochRef.current !== sessionEpoch
        );
      }
    );

    return () => {
      unmounted = true;
      unsubUser();
      unsubMatches();
    };
  }, [
    authReady,
    authUser,
    isEmailVerified,
    liveFirebaseUid,
    pushAccountUpdateToFirestore,
    reportCloudFailure,
    syncMatchesListToFirestore,
  ]);

  const flushImmediatePreferencesSave = useCallback(
    (nextPrefs: AppPreferences) => {
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
      pendingPrefsSaveRef.current = null;
      savePreferences(nextPrefs, undefined, activePartitionUidRef.current);
      if (!remoteApplyingAccountRef.current && !switchingPartitionRef.current) {
        void pushAccountUpdateToFirestore(profileRef.current, nextPrefs);
      }
    },
    [pushAccountUpdateToFirestore]
  );

  const flushPendingPreferencesSave = useCallback(async (): Promise<CloudOperationResult> => {
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    const activeUid = activePartitionUidRef.current;
    const mergedPatch = mergePendingPreferencesPatch(
      loadPendingPreferencesPatch(undefined, activeUid),
      pendingPrefsPatchRef.current
    );
    pendingPrefsPatchRef.current = mergedPatch;
    if (mergedPatch) {
      savePendingPreferencesPatch(mergedPatch, undefined, activeUid);
    }
    const toSave = pendingPrefsSaveRef.current;
    if (toSave) {
      pendingPrefsSaveRef.current = null;
      savePreferences(toSave, undefined, activeUid);
    }
    const targetPrefs =
      toSave ?? (mergedPatch ? { ...preferencesRef.current, ...mergedPatch } : null);
    if (targetPrefs && !remoteApplyingAccountRef.current && !switchingPartitionRef.current) {
      return await pushAccountUpdateToFirestore(profileRef.current, targetPrefs);
    }
    return { ok: true, error: null };
  }, [pushAccountUpdateToFirestore]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.appTheme = preferences.appTheme;
    const animTokens = resolveAnimationTokens(preferences);
    for (const [prop, value] of Object.entries(animTokens.cssVars)) {
      root.style.setProperty(prop, value);
    }
    root.dataset.animationLevel = animTokens.dataset.animationLevel;
    root.dataset.pieceAnimType = animTokens.dataset.pieceAnimType;
    root.dataset.captureEffect = animTokens.dataset.captureEffect;
    root.dataset.pieceMotion = animTokens.dataset.pieceMotion;
    root.dataset.moveTrail = animTokens.dataset.moveTrail;
    root.dataset.landingRipple = animTokens.dataset.landingRipple;
    root.dataset.castleAnim = animTokens.dataset.castleAnim;
    root.dataset.promotionFx = animTokens.dataset.promotionFx;
    root.dataset.checkmateAnim = animTokens.dataset.checkmateAnim;
    root.dataset.badgeMotion = animTokens.dataset.badgeMotion;
    root.dataset.highlightMotion = animTokens.dataset.highlightMotion;
    root.dataset.evalMotion = animTokens.dataset.evalMotion;
    root.dataset.uiTransitions = animTokens.dataset.uiTransitions;
    root.dataset.uiAnimationLevel = animTokens.dataset.uiAnimationLevel;
    root.dataset.uiTransitionStyle = animTokens.dataset.uiTransitionStyle;
    root.dataset.uiPageMotion = animTokens.dataset.uiPageMotion;
    root.dataset.uiStagger = animTokens.dataset.uiStagger;
    root.dataset.uiModalMotion = animTokens.dataset.uiModalMotion;
    root.dataset.uiMicroMotion = animTokens.dataset.uiMicroMotion;
    root.dataset.uiThemeMotion = animTokens.dataset.uiThemeMotion;
    root.dataset.pieceLift = animTokens.dataset.pieceLift;
    root.lang = preferences.language;

    if (lastSyncedAppIconRef.current === null) {
      const initialIcon = preferences.appIcon;
      lastSyncedAppIconRef.current = initialIcon;
      const electronBridge = typeof window !== 'undefined' ? window.crownlineElectron : undefined;
      const androidBridge = typeof window !== 'undefined' ? window.CrownlineAndroidIcon : undefined;
      if (
        initialPrefsStatusRef.current === 'missing' &&
        electronBridge &&
        typeof electronBridge.getAppIcon === 'function'
      ) {
        syncBrowserFavicon(initialIcon);
        Promise.resolve(electronBridge.getAppIcon())
          .then((persistedRaw) => {
            if (lastSyncedAppIconRef.current !== initialIcon) return;
            const persistedId = resolveAppIconId(persistedRaw);
            if (persistedId !== preferencesRef.current.appIcon) {
              lastSyncedAppIconRef.current = persistedId;
              syncBrowserFavicon(persistedId);
              setPreferences((prev) =>
                prev.appIcon === persistedId ? prev : { ...prev, appIcon: persistedId }
              );
            }
          })
          .catch(() => {});
      } else if (androidBridge && typeof androidBridge.getActiveAppIcon === 'function') {
        syncBrowserFavicon(initialIcon);
        try {
          const activeNativeIcon = resolveAppIconId(androidBridge.getActiveAppIcon());
          if (
            initialPrefsStatusRef.current === 'missing' &&
            activeNativeIcon !== preferencesRef.current.appIcon
          ) {
            lastSyncedAppIconRef.current = activeNativeIcon;
            syncBrowserFavicon(activeNativeIcon);
            setPreferences((prev) =>
              prev.appIcon === activeNativeIcon ? prev : { ...prev, appIcon: activeNativeIcon }
            );
          }
        } catch {
          // Ignore native bridge read errors
        }
      } else {
        applyNativeAppIcon(preferences.appIcon, {
          syncFavicon: syncBrowserFavicon,
          win: electronBridge ? { crownlineElectron: electronBridge } : null,
        });
      }
    } else if (lastSyncedAppIconRef.current !== preferences.appIcon) {
      lastSyncedAppIconRef.current = preferences.appIcon;
      const electronBridge = typeof window !== 'undefined' ? window.crownlineElectron : undefined;
      applyNativeAppIcon(preferences.appIcon, {
        syncFavicon: syncBrowserFavicon,
        win: electronBridge ? { crownlineElectron: electronBridge } : null,
      });
    } else {
      syncBrowserFavicon(preferences.appIcon);
    }

    if (prefsMountedRef.current) {
      if (remoteApplyingAccountRef.current || switchingPartitionRef.current) return;
      pendingPrefsSaveRef.current = preferences;
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
      }
      prefsSaveTimerRef.current = window.setTimeout(() => {
        prefsSaveTimerRef.current = null;
        if (pendingPrefsSaveRef.current) {
          const toSave = pendingPrefsSaveRef.current;
          pendingPrefsSaveRef.current = null;
          savePreferences(toSave, undefined, activePartitionUidRef.current);
          if (!remoteApplyingAccountRef.current && !switchingPartitionRef.current) {
            void pushAccountUpdateToFirestore(profileRef.current, toSave);
          }
        }
      }, 150);
    } else {
      prefsMountedRef.current = true;
    }
  }, [preferences, flushImmediatePreferencesSave, pushAccountUpdateToFirestore]);

  useEffect(() => {
    savedMatchesRef.current = savedMatches;
    if (matchesMountedRef.current) {
      if (switchingPartitionRef.current) return;
      saveMatches(savedMatches, undefined, activePartitionUidRef.current);
      const currentUser = authUserRef.current;
      if (
        !remoteApplyingMatchesRef.current &&
        currentUser &&
        currentUser.emailVerified &&
        userDocExistsRef.current &&
        matchesSnapshotReadyForUidRef.current === currentUser.uid
      ) {
        void syncMatchesListToFirestore(currentUser.uid, savedMatches);
      }
    } else {
      matchesMountedRef.current = true;
    }
  }, [savedMatches, syncMatchesListToFirestore]);

  useEffect(() => () => { void flushPendingPreferencesSave(); }, [flushPendingPreferencesSave]);

  const updatePreferences = useCallback(
    (patch: Partial<AppPreferences>) => {
      const nextPrefs: AppPreferences = { ...preferencesRef.current, ...patch };
      preferencesRef.current = nextPrefs;
      const activeUid = activePartitionUidRef.current;
      const mergedPatch = mergePendingPreferencesPatch(
        mergePendingPreferencesPatch(
          loadPendingPreferencesPatch(undefined, activeUid),
          pendingPrefsPatchRef.current
        ),
        patch
      );
      pendingPrefsPatchRef.current = mergedPatch;
      savePendingPreferencesPatch(mergedPatch, undefined, activeUid);
      pendingPrefsSaveRef.current = nextPrefs;

      if (patch.appIcon !== undefined) {
        const iconChanged = lastSyncedAppIconRef.current !== nextPrefs.appIcon;
        lastSyncedAppIconRef.current = nextPrefs.appIcon;
        applyNativeAppIcon(nextPrefs.appIcon, {
          persistBeforeNative: () => flushImmediatePreferencesSave(nextPrefs),
          syncFavicon: syncBrowserFavicon,
          win: iconChanged && typeof window !== 'undefined' ? window : null,
        });
      }

      setPreferences(nextPrefs);
    },
    [flushImmediatePreferencesSave]
  );

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>): StorageWriteResult => {
      const nextProfile: UserProfile = { ...profileRef.current, ...patch };
      const writeResult = saveProfile(nextProfile, undefined, activePartitionUidRef.current);
      if (!writeResult.ok && writeResult.error === 'quota_exceeded' && patch.avatarImage) {
        return writeResult;
      }
      profileRef.current = nextProfile;
      setProfile(nextProfile);
      if (!remoteApplyingAccountRef.current && !switchingPartitionRef.current) {
        void pushAccountUpdateToFirestore(nextProfile, preferencesRef.current);
      }
      return writeResult;
    },
    [pushAccountUpdateToFirestore]
  );

  const acceptGuestMigration = useCallback(async () => {
    const currentUser = authUserRef.current;
    if (!currentUser) return;
    const uid = currentUser.uid;
    const guestSnap = inspectGuestPartition();
    setGuestMigrationDecision(uid, 'accepted');
    setPendingGuestMigration(null);

    if (!guestSnap.hasAnyGuestData) return;

    const nextProfile = guestSnap.hasCustomProfile
      ? mergeGoogleIdentityIntoProfile(
          guestSnap.guestProfile,
          currentUser.displayName,
          currentUser.photoURL
        )
      : profileRef.current;
    const nextPrefs = guestSnap.hasCustomPreferences
      ? guestSnap.guestPreferences
      : preferencesRef.current;

    const existingIds = new Set(savedMatchesRef.current.map((m) => m.id));
    const mergedMatches = [
      ...savedMatchesRef.current,
      ...guestSnap.guestMatches.filter((m) => !existingIds.has(m.id)),
    ].slice(0, MAX_SAVED_MATCHES);

    profileRef.current = nextProfile;
    preferencesRef.current = nextPrefs;
    savedMatchesRef.current = mergedMatches;

    saveProfile(nextProfile, undefined, uid);
    savePreferences(nextPrefs, undefined, uid);
    if (mergedMatches.length > 0) {
      saveMatches(mergedMatches, undefined, uid);
    }

    clearGuestPartition();

    setProfile(nextProfile);
    setPreferences(nextPrefs);
    setSavedMatches(mergedMatches);

    if (currentUser.emailVerified && userDocExistsRef.current) {
      await pushAccountUpdateToFirestore(nextProfile, nextPrefs);
      if (mergedMatches.length > 0) {
        await syncMatchesListToFirestore(uid, mergedMatches);
      }
    }
  }, [pushAccountUpdateToFirestore, syncMatchesListToFirestore]);

  const declineGuestMigration = useCallback(() => {
    const currentUser = authUserRef.current;
    if (!currentUser) return;
    setGuestMigrationDecision(currentUser.uid, 'declined');
    setPendingGuestMigration(null);
  }, []);

  const performWebGoogleOAuth = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, googleProvider);
      setIsGooglePickerOpen(false);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const isInIframe =
        typeof window !== 'undefined' &&
        (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();
      if (
        !isInIframe &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          setIsGooglePickerOpen(false);
          return true;
        } catch (redirectErr) {
          const redirectCode = (redirectErr as { code?: string })?.code ?? '';
          setAuthError(
            redirectCode ||
              (redirectErr instanceof Error ? redirectErr.message : 'auth/unknown')
          );
          return false;
        }
      }
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const pickNativeDeviceGoogleAccount = useCallback(async (): Promise<boolean> => {
    if (!isNativeAndroidGooglePickerAvailable()) {
      return performWebGoogleOAuth();
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await invokeNativeAndroidGooglePicker();
      if (res.ok && res.account) {
        applyPersistedAccountSignIn(res.account);
        setIsGooglePickerOpen(false);
        return true;
      }
      if (!res.cancelled && res.error) {
        setAuthError(res.error);
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, [applyPersistedAccountSignIn, performWebGoogleOAuth]);

  const selectSavedGoogleAccount = useCallback(
    (account: PersistedAuthAccount) => {
      setAuthError(null);
      applyPersistedAccountSignIn(account);
      setIsGooglePickerOpen(false);
    },
    [applyPersistedAccountSignIn]
  );

  const removeSavedGoogleAccount = useCallback((uid: string) => {
    const nextList = removeSavedAuthAccount(uid).filter((a) => a.providerId !== 'password');
    setSavedGoogleAccounts(nextList);
  }, []);

  const closeGooglePicker = useCallback(() => {
    setIsGooglePickerOpen(false);
  }, []);

  const signInWithAnotherGoogleAccount = useCallback(async (): Promise<boolean> => {
    if (isNativeAndroidGooglePickerAvailable()) {
      return pickNativeDeviceGoogleAccount();
    }
    return performWebGoogleOAuth();
  }, [performWebGoogleOAuth, pickNativeDeviceGoogleAccount]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    const currentSaved = loadSavedAuthAccounts().filter((a) => a.providerId !== 'password');
    setSavedGoogleAccounts(currentSaved);
    if (currentSaved.length > 0) {
      setIsGooglePickerOpen(true);
      return false;
    }
    if (isNativeAndroidGooglePickerAvailable()) {
      return pickNativeDeviceGoogleAccount();
    }
    return performWebGoogleOAuth();
  }, [performWebGoogleOAuth, pickNativeDeviceGoogleAccount]);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        const cleanedName = displayName.trim().slice(0, 40) || 'Player';
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateFirebaseAuthProfile(cred.user, { displayName: cleanedName });

        const newUid = cred.user.uid;
        const baseProfileForNewUser = loadProfile(undefined, newUid);
        const nextLocalProfile: UserProfile = {
          ...baseProfileForNewUser,
          displayName: cleanedName,
        };
        saveProfile(nextLocalProfile, undefined, newUid);
        if (activePartitionUidRef.current === newUid) {
          profileRef.current = nextLocalProfile;
          setProfile(nextLocalProfile);
        }

        await sendEmailVerification(cred.user);
        setVerificationEmailSent(true);
        return true;
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    const currentUser = auth.currentUser ?? authUserRef.current;
    if (!currentUser) return false;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendEmailVerification(currentUser);
      setVerificationEmailSent(true);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshEmailVerificationStatus = useCallback(async (): Promise<boolean> => {
    const currentUser = auth.currentUser ?? authUserRef.current;
    if (!currentUser) return false;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await reload(currentUser);
      await currentUser.getIdToken(true);
      const updatedUser = auth.currentUser ?? currentUser;
      authUserRef.current = updatedUser;
      setAuthUser(updatedUser);
      const verified = Boolean(updatedUser.emailVerified);
      setIsEmailVerified(verified);
      if (verified) {
        setVerificationEmailSent(false);
      }
      return verified;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resetPasswordForEmail = useCallback(async (email: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(code || (err instanceof Error ? err.message : 'auth/unknown'));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const clearCloudSyncError = useCallback(() => {
    setCloudSyncError(null);
  }, []);

  const signOutAccount = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await flushPendingPreferencesSave();
      persistedSessionRef.current = null;
      clearActiveAuthSession();
      setSavedGoogleAccounts(
        loadSavedAuthAccounts().filter((a) => a.providerId !== 'password')
      );
      if (auth.currentUser) {
        await signOut(auth);
      } else {
        const prevUid = activePartitionUidRef.current;
        authUserRef.current = null;
        setAuthUser(null);
        setIsEmailVerified(false);
        if (prevUid !== null) {
          authSessionEpochRef.current += 1;
          switchActiveStoragePartition(null);
        }
      }
      setCloudSyncError(null);
      setCloudSyncStatus('local');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setAuthBusy(false);
    }
  }, [flushPendingPreferencesSave, switchActiveStoragePartition]);

  return {
    preferences,
    profile,
    savedMatches,
    setSavedMatches,
    preferencesRef,
    profileRef,
    updatePreferences,
    updateProfile,
    flushPendingPreferencesSave,
    authUser,
    isEmailVerified,
    verificationEmailSent,
    pendingGuestMigration,
    acceptGuestMigration,
    declineGuestMigration,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    authReady,
    authBusy,
    authError,
    cloudSyncStatus,
    cloudSyncError,
    clearCloudSyncError,
    savedGoogleAccounts,
    isGooglePickerOpen,
    hasNativeGooglePicker: isNativeAndroidGooglePickerAvailable(),
    closeGooglePicker,
    selectSavedGoogleAccount,
    removeSavedGoogleAccount,
    pickNativeDeviceGoogleAccount,
    signInWithAnotherGoogleAccount,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPasswordForEmail,
    clearAuthError,
    signOutAccount,
  };
}
