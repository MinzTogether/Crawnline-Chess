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
  persistBeforeNative?: () => void;
  syncFavicon?: (iconId: AppIconId) => void;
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

export function applyNativeAppIcon(
  rawIconId: unknown,
  options: ApplyAppIconOptions = {}
): AppIconSyncResult {
  const iconId = resolveAppIconId(rawIconId);

  if (options.persistBeforeNative) {
    options.persistBeforeNative();
  }

  if (options.syncFavicon) {
    try {
      options.syncFavicon(iconId);
    } catch {
    }
  }

  const targetWindow = options.win !== undefined ? options.win : getDefaultWindow();
  let androidInvoked = false;
  let electronInvoked = false;

  const androidBridge = targetWindow?.CrownlineAndroidIcon;
  if (androidBridge && typeof androidBridge.setAppIcon === 'function') {
    try {
      androidBridge.setAppIcon(iconId);
      androidInvoked = true;
    } catch {
    }
  }

  const electronBridge = targetWindow?.crownlineElectron;
  if (electronBridge && typeof electronBridge.setAppIcon === 'function') {
    try {
      const maybePromise = electronBridge.setAppIcon(iconId);
      electronInvoked = true;
      if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
        (maybePromise as Promise<unknown>).catch(() => {
        });
      }
    } catch {
    }
  }

  return {
    iconId,
    androidInvoked,
    electronInvoked,
  };
}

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
    }
  }

  return null;
}

