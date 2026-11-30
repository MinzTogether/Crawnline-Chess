import { resolveAppIconId, type AppIconId } from './appIconCatalog';

export interface AndroidAppIconBridge {
  setAppIcon: (iconId: AppIconId) => boolean | void;
  getActiveAppIcon?: () => string;
}

export interface ElectronAppIconResult {
  ok: boolean;
  iconId?: string;
  error?: string;
}

export interface ElectronAppIconBridge {
  setAppIcon: (iconId: AppIconId) => Promise<ElectronAppIconResult | boolean | void> | ElectronAppIconResult | boolean | void;
  getAppIcon?: () => Promise<string> | string;
}

export interface NativeAppIconWindowLike {
  CrownlineAndroidIcon?: AndroidAppIconBridge;
  crownlineElectron?: ElectronAppIconBridge;
}

declare global {
  interface Window {
    CrownlineAndroidIcon?: AndroidAppIconBridge;
    crownlineElectron?: ElectronAppIconBridge;
  }
}

export interface ApplyAppIconOptions {
  /**
   * Runs synchronously BEFORE any native Android/Windows icon bridge is invoked
   * so localStorage is guaranteed flushed prior to Android <activity-alias> toggles.
   */
  persistBeforeNative?: () => void;
  /** Optional browser favicon synchronizer. */
  syncFavicon?: (iconId: AppIconId) => void;
  /** Explicit window-like target (used for deterministic unit testing). */
  win?: NativeAppIconWindowLike | null;
}

export interface AppIconSyncResult {
  iconId: AppIconId;
  androidInvoked: boolean;
  electronInvoked: boolean;
}

function getDefaultWindow(): NativeAppIconWindowLike | null {
  if (typeof window === 'undefined') return null;
  return window;
}

/**
 * Synchronizes the chosen App Icon across Web favicon, Android APK (<activity-alias>),
 * and Windows Electron EXE (win.setIcon + userData/app-icon.txt).
 *
 * Guarantees:
 * 1. Validates/normalizes iconId via resolveAppIconId before touching native bridges.
 * 2. Executes `persistBeforeNative` synchronously BEFORE invoking Android's native bridge.
 * 3. Safely swallows bridge exceptions or rejected Promises so web/non-native runs never crash.
 */
export function applyNativeAppIcon(
  rawIconId: unknown,
  options: ApplyAppIconOptions = {}
): AppIconSyncResult {
  const iconId = resolveAppIconId(rawIconId);

  // Step 1: Flush localStorage synchronously BEFORE toggling Android <activity-alias>
  if (options.persistBeforeNative) {
    options.persistBeforeNative();
  }

  // Step 2: Update web browser favicon immediately
  if (options.syncFavicon) {
    try {
      options.syncFavicon(iconId);
    } catch {
      // Never block native icon update if favicon DOM mutation fails
    }
  }

  const targetWindow = options.win !== undefined ? options.win : getDefaultWindow();
  let androidInvoked = false;
  let electronInvoked = false;

  // Step 3: Android APK bridge (native AppIconManager is idempotent on startup)
  const androidBridge = targetWindow?.CrownlineAndroidIcon;
  if (androidBridge && typeof androidBridge.setAppIcon === 'function') {
    try {
      androidBridge.setAppIcon(iconId);
      androidInvoked = true;
    } catch {
      // Ignore native bridge faults cleanly
    }
  }

  // Step 4: Windows Electron bridge (win.setIcon + userData/app-icon.txt)
  const electronBridge = targetWindow?.crownlineElectron;
  if (electronBridge && typeof electronBridge.setAppIcon === 'function') {
    try {
      const maybePromise = electronBridge.setAppIcon(iconId);
      electronInvoked = true;
      if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
        (maybePromise as Promise<unknown>).catch(() => {
          // Swallow IPC rejection safely
        });
      }
    } catch {
      // Ignore Electron bridge faults cleanly
    }
  }

  return {
    iconId,
    androidInvoked,
    electronInvoked,
  };
}

/**
 * Reads the currently persisted/active native app icon (Windows userData/app-icon.txt
 * or Android active <activity-alias>) when available. Returns null in regular browsers.
 */
export async function readNativePersistedAppIcon(
  win?: NativeAppIconWindowLike | null
): Promise<AppIconId | null> {
  const targetWindow = win !== undefined ? win : getDefaultWindow();
  if (!targetWindow) return null;

  const electronBridge = targetWindow.crownlineElectron;
  if (electronBridge && typeof electronBridge.getAppIcon === 'function') {
    try {
      const raw = await electronBridge.getAppIcon();
      if (typeof raw === 'string' && raw.trim().length > 0) {
        return resolveAppIconId(raw.trim());
      }
    } catch {
      // Ignore bridge error and fall through
    }
  }

  const androidBridge = targetWindow.CrownlineAndroidIcon;
  if (androidBridge && typeof androidBridge.getActiveAppIcon === 'function') {
    try {
      const raw = androidBridge.getActiveAppIcon();
      if (typeof raw === 'string' && raw.trim().length > 0) {
        return resolveAppIconId(raw.trim());
      }
    } catch {
      // Ignore bridge error
    }
  }

  return null;
}

