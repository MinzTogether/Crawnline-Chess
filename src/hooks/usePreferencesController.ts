import { useCallback, useEffect, useRef, useState } from 'react';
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
import { resolveAnimationTokens } from '../utils/animationConfig';
import { resolveAppIconId } from '../utils/appIconCatalog';
import { applyNativeAppIcon } from '../utils/nativeAppIcon';
import { syncBrowserFavicon } from '../components/AppIcons';

export function usePreferencesController() {
  const initialPrefsStatusRef = useRef<StorageLoadStatus>('ok');
  const [preferences, setPreferences] = useState<AppPreferences>(() => {
    const loaded = loadPreferencesWithStatus();
    initialPrefsStatusRef.current = loaded.status;
    return loaded.data;
  });
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [savedMatches, setSavedMatches] = useState<SavedMatch[]>(() => loadSavedMatches());

  const prefsMountedRef = useRef(false);
  const matchesMountedRef = useRef(false);
  const preferencesRef = useRef<AppPreferences>(preferences);
  preferencesRef.current = preferences;
  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;
  const mutedRef = useRef<boolean>(preferences.muted);
  mutedRef.current = preferences.muted;

  const lastSyncedAppIconRef = useRef<AppIconId | null>(null);
  const pendingPrefsSaveRef = useRef<AppPreferences | null>(null);
  const prefsSaveTimerRef = useRef<number | null>(null);

  const flushImmediatePreferencesSave = useCallback((nextPrefs: AppPreferences) => {
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    pendingPrefsSaveRef.current = null;
    savePreferences(nextPrefs);
  }, []);

  const flushPendingPreferencesSave = useCallback(() => {
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
      prefsSaveTimerRef.current = null;
    }
    if (pendingPrefsSaveRef.current) {
      const toSave = pendingPrefsSaveRef.current;
      pendingPrefsSaveRef.current = null;
      savePreferences(toSave);
    }
  }, []);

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
        }
      }, 150);
    } else {
      prefsMountedRef.current = true;
    }
  }, [preferences, flushImmediatePreferencesSave]);

  useEffect(() => {
    if (matchesMountedRef.current) {
      saveMatches(savedMatches);
    } else {
      matchesMountedRef.current = true;
    }
  }, [savedMatches]);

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

  const updateProfile = useCallback((patch: Partial<UserProfile>): StorageWriteResult => {
    const nextProfile: UserProfile = { ...profileRef.current, ...patch };
    const writeResult = saveProfile(nextProfile);
    if (!writeResult.ok && writeResult.error === 'quota_exceeded' && patch.avatarImage) {
      return writeResult;
    }
    profileRef.current = nextProfile;
    setProfile(nextProfile);
    return writeResult;
  }, []);

  return {
    preferences,
    profile,
    savedMatches,
    setSavedMatches,
    preferencesRef,
    profileRef,
    mutedRef,
    updatePreferences,
    updateProfile,
    flushPendingPreferencesSave,
  };
}
