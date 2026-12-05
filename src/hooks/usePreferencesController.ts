import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  loadPreferencesWithStatus,
  loadProfile,
  loadSavedMatches,
  saveMatches,
  savePreferences,
  saveProfile,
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
  googleProvider,
  handleFirestoreError,
  onAuthStateChanged,
  OperationType,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateFirebaseAuthProfile,
  type User,
} from '../firebase/client';
import {
  buildSavedMatchPayload,
  buildUserAccountPayload,
  buildUserAccountUpdatePayload,
  mergeGoogleIdentityIntoProfile,
  parseSavedMatchDocs,
  parseUserAccountDoc,
  sanitizeFirestoreId,
} from '../firebase/userSync';
import { resolveAnimationTokens } from '../utils/animationConfig';
import { resolveAppIconId } from '../utils/appIconCatalog';
import { applyNativeAppIcon } from '../utils/nativeAppIcon';
import { syncBrowserFavicon } from '../components/AppIcons';

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';
export type AuthAccountSummary = Pick<User, 'uid' | 'email' | 'displayName' | 'photoURL'>;

export function usePreferencesController() {
  const initialPrefsStatusRef = useRef<StorageLoadStatus>('ok');
  const [preferences, setPreferences] = useState<AppPreferences>(() => {
    const loaded = loadPreferencesWithStatus();
    initialPrefsStatusRef.current = loaded.status;
    return loaded.data;
  });
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [savedMatches, setSavedMatches] = useState<SavedMatch[]>(() => loadSavedMatches());

  const [authUser, setAuthUser] = useState<User | null>(() => auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('local');

  const prefsMountedRef = useRef(false);
  const matchesMountedRef = useRef(false);
  const preferencesRef = useRef<AppPreferences>(preferences);
  preferencesRef.current = preferences;
  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;
  const savedMatchesRef = useRef<SavedMatch[]>(savedMatches);
  savedMatchesRef.current = savedMatches;

  const authUserRef = useRef<User | null>(authUser);
  authUserRef.current = authUser;
  const userDocExistsRef = useRef<boolean>(false);
  const remoteApplyingAccountRef = useRef<boolean>(false);
  const remoteApplyingMatchesRef = useRef<boolean>(false);
  const remoteMatchSignaturesRef = useRef<Map<string, string>>(new Map());
  const initialMatchesSeededForUidRef = useRef<string | null>(null);

  const lastSyncedAppIconRef = useRef<AppIconId | null>(null);
  const pendingPrefsSaveRef = useRef<AppPreferences | null>(null);
  const prefsSaveTimerRef = useRef<number | null>(null);

  const pushAccountUpdateToFirestore = useCallback(
    async (nextProfile: UserProfile, nextPrefs: AppPreferences) => {
      const currentUser = authUserRef.current;
      if (!currentUser || !userDocExistsRef.current) return;
      const userPath = `users/${currentUser.uid}`;
      setCloudSyncStatus('syncing');
      try {
        const updatePayload = buildUserAccountUpdatePayload(
          currentUser.uid,
          nextProfile,
          nextPrefs,
          serverTimestamp()
        );
        await updateDoc(doc(db, 'users', currentUser.uid), updatePayload);
        setCloudSyncStatus('synced');
      } catch (error) {
        setCloudSyncStatus('error');
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    },
    []
  );

  const syncMatchesListToFirestore = useCallback(async (uid: string, matches: SavedMatch[]) => {
    if (!userDocExistsRef.current) return;
    const baseOrder = Date.now();
    for (let idx = 0; idx < matches.length; idx++) {
      const m = matches[idx];
      const matchId = sanitizeFirestoreId(m.id, `match-${idx + 1}`);
      const signature = JSON.stringify({
        date: m.date,
        whiteName: m.whiteName,
        blackName: m.blackName,
        result: m.result,
        reason: m.reason,
        openingName: m.openingName,
        movesCount: m.movesCount,
        pgn: m.pgn,
        whiteAccuracy: m.whiteAccuracy ?? -1,
        blackAccuracy: m.blackAccuracy ?? -1,
        whiteGameElo: m.whiteGameElo ?? -1,
        blackGameElo: m.blackGameElo ?? -1,
        userSide: m.userSide ?? 'w',
      });
      const existingSig = remoteMatchSignaturesRef.current.get(matchId);
      if (existingSig === signature) continue;

      const matchPath = `users/${uid}/matches/${matchId}`;
      const sortOrder = Math.max(0, baseOrder - idx * 1000);
      const fullPayload = buildSavedMatchPayload(
        uid,
        { ...m, id: matchId },
        sortOrder,
        serverTimestamp(),
        serverTimestamp()
      );

      setCloudSyncStatus('syncing');
      try {
        if (remoteMatchSignaturesRef.current.has(matchId)) {
          const {
            uid: _uid,
            id: _id,
            createdAt: _createdAt,
            sortOrder: _sortOrder,
            ...updateFields
          } = fullPayload;
          void _uid;
          void _id;
          void _createdAt;
          void _sortOrder;
          await updateDoc(doc(db, 'users', uid, 'matches', matchId), updateFields);
        } else {
          await setDoc(doc(db, 'users', uid, 'matches', matchId), fullPayload);
        }
        remoteMatchSignaturesRef.current.set(matchId, signature);
        setCloudSyncStatus('synced');
      } catch (error) {
        setCloudSyncStatus('error');
        handleFirestoreError(
          error,
          remoteMatchSignaturesRef.current.has(matchId)
            ? OperationType.UPDATE
            : OperationType.CREATE,
          matchPath
        );
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      authUserRef.current = user;
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        userDocExistsRef.current = false;
        remoteMatchSignaturesRef.current.clear();
        initialMatchesSeededForUidRef.current = null;
        setCloudSyncStatus('local');
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !authUser) {
      return;
    }

    const uid = authUser.uid;
    const userPath = `users/${uid}`;
    const matchesPath = `users/${uid}/matches`;
    let unmounted = false;
    let seedingAccount = false;

    setCloudSyncStatus('syncing');

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      async (snapshot) => {
        if (unmounted) return;
        if (!snapshot.exists()) {
          if (seedingAccount) return;
          seedingAccount = true;
          const mergedProfile = mergeGoogleIdentityIntoProfile(
            profileRef.current,
            authUser.displayName,
            authUser.photoURL
          );
          profileRef.current = mergedProfile;
          saveProfile(mergedProfile);
          setProfile(mergedProfile);

          const initialPayload = buildUserAccountPayload(
            uid,
            mergedProfile,
            preferencesRef.current,
            serverTimestamp(),
            serverTimestamp()
          );
          try {
            await setDoc(doc(db, 'users', uid), initialPayload);
            if (unmounted) return;
            userDocExistsRef.current = true;
            setCloudSyncStatus('synced');
            if (
              initialMatchesSeededForUidRef.current !== uid &&
              savedMatchesRef.current.length > 0
            ) {
              initialMatchesSeededForUidRef.current = uid;
              await syncMatchesListToFirestore(uid, savedMatchesRef.current);
            }
          } catch (error) {
            if (!unmounted) setCloudSyncStatus('error');
            handleFirestoreError(error, OperationType.CREATE, userPath);
          }
          return;
        }

        userDocExistsRef.current = true;
        const parsed = parseUserAccountDoc(snapshot.data() as Record<string, unknown>);
        remoteApplyingAccountRef.current = true;
        profileRef.current = parsed.profile;
        preferencesRef.current = parsed.preferences;
        saveProfile(parsed.profile);
        savePreferences(parsed.preferences);
        setProfile(parsed.profile);
        setPreferences(parsed.preferences);
        window.setTimeout(() => {
          remoteApplyingAccountRef.current = false;
        }, 0);
        setCloudSyncStatus('synced');

        if (
          initialMatchesSeededForUidRef.current !== uid &&
          remoteMatchSignaturesRef.current.size === 0 &&
          savedMatchesRef.current.length > 0
        ) {
          initialMatchesSeededForUidRef.current = uid;
          await syncMatchesListToFirestore(uid, savedMatchesRef.current);
        }
      },
      (error) => {
        if (!unmounted) setCloudSyncStatus('error');
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    );

    const unsubMatches = onSnapshot(
      collection(db, 'users', uid, 'matches'),
      async (snapshot) => {
        if (unmounted) return;
        if (snapshot.empty) {
          if (
            userDocExistsRef.current &&
            initialMatchesSeededForUidRef.current !== uid &&
            savedMatchesRef.current.length > 0
          ) {
            initialMatchesSeededForUidRef.current = uid;
            await syncMatchesListToFirestore(uid, savedMatchesRef.current);
          }
          return;
        }

        const rawDocs: Array<Record<string, unknown>> = [];
        const nextSigs = new Map<string, string>();
        for (const docSnap of snapshot.docs) {
          const data = docSnap.data() as Record<string, unknown>;
          rawDocs.push(data);
          const matchId = typeof data.id === 'string' ? data.id : docSnap.id;
          nextSigs.set(
            matchId,
            JSON.stringify({
              date: data.date,
              whiteName: data.whiteName,
              blackName: data.blackName,
              result: data.result,
              reason: data.reason,
              openingName: data.openingName,
              movesCount: data.movesCount,
              pgn: data.pgn,
              whiteAccuracy: typeof data.whiteAccuracy === 'number' ? data.whiteAccuracy : -1,
              blackAccuracy: typeof data.blackAccuracy === 'number' ? data.blackAccuracy : -1,
              whiteGameElo: typeof data.whiteGameElo === 'number' ? data.whiteGameElo : -1,
              blackGameElo: typeof data.blackGameElo === 'number' ? data.blackGameElo : -1,
              userSide: data.userSide ?? 'w',
            })
          );
        }
        remoteMatchSignaturesRef.current = nextSigs;
        initialMatchesSeededForUidRef.current = uid;

        const parsedMatches = parseSavedMatchDocs(rawDocs);
        remoteApplyingMatchesRef.current = true;
        savedMatchesRef.current = parsedMatches;
        saveMatches(parsedMatches);
        setSavedMatches(parsedMatches);
        window.setTimeout(() => {
          remoteApplyingMatchesRef.current = false;
        }, 0);
      },
      (error) => {
        if (!unmounted) setCloudSyncStatus('error');
        handleFirestoreError(error, OperationType.LIST, matchesPath);
      }
    );

    return () => {
      unmounted = true;
      unsubUser();
      unsubMatches();
    };
  }, [authReady, authUser, syncMatchesListToFirestore]);

  const flushImmediatePreferencesSave = useCallback(
    (nextPrefs: AppPreferences) => {
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
        prefsSaveTimerRef.current = null;
      }
      pendingPrefsSaveRef.current = null;
      savePreferences(nextPrefs);
      if (!remoteApplyingAccountRef.current) {
        void pushAccountUpdateToFirestore(profileRef.current, nextPrefs);
      }
    },
    [pushAccountUpdateToFirestore]
  );

  const flushPendingPreferencesSave = useCallback(() => {
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    if (pendingPrefsSaveRef.current) {
      const toSave = pendingPrefsSaveRef.current;
      pendingPrefsSaveRef.current = null;
      savePreferences(toSave);
      if (!remoteApplyingAccountRef.current) {
        void pushAccountUpdateToFirestore(profileRef.current, toSave);
      }
    }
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
      } else {
        applyNativeAppIcon(preferences.appIcon, {
          syncFavicon: syncBrowserFavicon,
        });
      }
    } else if (lastSyncedAppIconRef.current !== preferences.appIcon) {
      lastSyncedAppIconRef.current = preferences.appIcon;
      applyNativeAppIcon(preferences.appIcon, {
        persistBeforeNative: () => flushImmediatePreferencesSave(preferences),
        syncFavicon: syncBrowserFavicon,
      });
    } else {
      syncBrowserFavicon(preferences.appIcon);
    }

    if (prefsMountedRef.current) {
      if (remoteApplyingAccountRef.current) return;
      pendingPrefsSaveRef.current = preferences;
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
      }
      prefsSaveTimerRef.current = window.setTimeout(() => {
        prefsSaveTimerRef.current = null;
        if (pendingPrefsSaveRef.current) {
          const toSave = pendingPrefsSaveRef.current;
          pendingPrefsSaveRef.current = null;
          savePreferences(toSave);
          if (!remoteApplyingAccountRef.current) {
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
      saveMatches(savedMatches);
      const currentUser = authUserRef.current;
      if (
        !remoteApplyingMatchesRef.current &&
        currentUser &&
        userDocExistsRef.current
      ) {
        void syncMatchesListToFirestore(currentUser.uid, savedMatches);
      }
    } else {
      matchesMountedRef.current = true;
    }
  }, [savedMatches, syncMatchesListToFirestore]);

  useEffect(() => () => flushPendingPreferencesSave(), [flushPendingPreferencesSave]);

  const updatePreferences = useCallback(
    (patch: Partial<AppPreferences>) => {
      const nextPrefs: AppPreferences = { ...preferencesRef.current, ...patch };
      preferencesRef.current = nextPrefs;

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
      const writeResult = saveProfile(nextProfile);
      if (!writeResult.ok && writeResult.error === 'quota_exceeded' && patch.avatarImage) {
        return writeResult;
      }
      profileRef.current = nextProfile;
      setProfile(nextProfile);
      if (!remoteApplyingAccountRef.current) {
        void pushAccountUpdateToFirestore(nextProfile, preferencesRef.current);
      }
      return writeResult;
    },
    [pushAccountUpdateToFirestore]
  );

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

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
        const nextLocalProfile: UserProfile = {
          ...profileRef.current,
          displayName: cleanedName,
        };
        profileRef.current = nextLocalProfile;
        saveProfile(nextLocalProfile);
        setProfile(nextLocalProfile);

        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateFirebaseAuthProfile(cred.user, { displayName: cleanedName });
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

  const signOutAccount = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      flushPendingPreferencesSave();
      await signOut(auth);
      setCloudSyncStatus('local');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setAuthBusy(false);
    }
  }, [flushPendingPreferencesSave]);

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
    authReady,
    authBusy,
    authError,
    cloudSyncStatus,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPasswordForEmail,
    clearAuthError,
    signOutAccount,
  };
}
