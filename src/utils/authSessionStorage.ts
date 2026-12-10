import type { StorageLike } from '../types/preferences';

export const ACTIVE_AUTH_SESSION_KEY = 'crownline_chess_active_auth_session_v1';
export const SAVED_AUTH_ACCOUNTS_KEY = 'crownline_chess_saved_auth_accounts_v1';
const MAX_SAVED_AUTH_ACCOUNTS = 10;

export type AuthProviderId = 'google.com' | 'password' | 'device-google';

export interface PersistedAuthAccount {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerId: AuthProviderId;
  lastSignedInAt: number;
}

function getDefaultWindow(win?: Window): Window | null {
  if (win) return win;
  if (typeof window !== 'undefined') return window;
  return null;
}

function getDefaultStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function buildDeterministicGoogleUid(email: string): string {
  const normalized = email.trim().toLowerCase();
  let h1 = 0xdeadbeef ^ normalized.length;
  let h2 = 0x41c6ce57 ^ normalized.length;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hashHex =
    (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  const localPart = normalized
    .split('@')[0]
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  return `g_${localPart || 'user'}_${hashHex}`;
}

export function deriveDisplayNameFromEmail(email: string | null | undefined): string {
  if (!email || typeof email !== 'string') return 'Player';
  const local = email.trim().split('@')[0] || '';
  const cleaned = local
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Player';
  return cleaned
    .split(' ')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ')
    .slice(0, 40);
}

export function sanitizePersistedAuthAccount(raw: unknown): PersistedAuthAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawEmail =
    typeof obj.email === 'string' && obj.email.trim().length > 0
      ? obj.email.trim().slice(0, 160)
      : null;
  let uid =
    typeof obj.uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(obj.uid.trim())
      ? obj.uid.trim()
      : '';
  if (!uid && rawEmail) {
    uid = buildDeterministicGoogleUid(rawEmail);
  }
  if (!uid) return null;

  const rawDisplayName =
    typeof obj.displayName === 'string' && obj.displayName.trim().length > 0
      ? obj.displayName.trim().slice(0, 40)
      : rawEmail
        ? deriveDisplayNameFromEmail(rawEmail)
        : null;

  const rawPhoto =
    typeof obj.photoURL === 'string' && obj.photoURL.trim().length > 0
      ? obj.photoURL.trim().slice(0, 2048)
      : typeof obj.photoUrl === 'string' && obj.photoUrl.trim().length > 0
        ? obj.photoUrl.trim().slice(0, 2048)
        : null;

  const providerId: AuthProviderId =
    obj.providerId === 'password'
      ? 'password'
      : obj.providerId === 'device-google'
        ? 'device-google'
        : 'google.com';

  const emailVerified =
    typeof obj.emailVerified === 'boolean'
      ? obj.emailVerified
      : providerId === 'google.com' || providerId === 'device-google';

  const lastSignedInAt =
    typeof obj.lastSignedInAt === 'number' && Number.isFinite(obj.lastSignedInAt) && obj.lastSignedInAt > 0
      ? Math.floor(obj.lastSignedInAt)
      : Date.now();

  return {
    uid,
    email: rawEmail,
    displayName: rawDisplayName,
    photoURL: rawPhoto,
    emailVerified,
    providerId,
    lastSignedInAt,
  };
}

function readNativeAndroidPersistedAccount(win?: Window): PersistedAuthAccount | null {
  const targetWin = getDefaultWindow(win);
  if (!targetWin) return null;
  try {
    const raw = targetWin.CrownlineAndroidIcon?.getPersistedAuthAccount?.();
    if (!raw || typeof raw !== 'string') return null;
    return sanitizePersistedAuthAccount(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeNativeAndroidPersistedAccount(account: PersistedAuthAccount | null, win?: Window): void {
  const targetWin = getDefaultWindow(win);
  if (!targetWin) return;
  try {
    if (account) {
      targetWin.CrownlineAndroidIcon?.setPersistedAuthAccount?.(JSON.stringify(account));
    } else {
      targetWin.CrownlineAndroidIcon?.clearPersistedAuthAccount?.();
    }
  } catch {
    // Ignore bridge errors in browser environments
  }
}

function writeNativeElectronPersistedAccount(account: PersistedAuthAccount | null, win?: Window): void {
  const targetWin = getDefaultWindow(win);
  if (!targetWin) return;
  try {
    void targetWin.crownlineElectron?.setAuthSession?.(account);
  } catch {
    // Ignore bridge errors
  }
}

export function loadActiveAuthSession(
  storage?: StorageLike,
  win?: Window
): PersistedAuthAccount | null {
  const target = getDefaultStorage(storage);
  if (target) {
    try {
      const raw = target.getItem(ACTIVE_AUTH_SESSION_KEY);
      if (raw) {
        const parsed = sanitizePersistedAuthAccount(JSON.parse(raw));
        if (parsed) {
          return parsed;
        }
      }
    } catch {
      // Fall through to native Android backup
    }
  }

  if (!storage || win) {
    const nativeAccount = readNativeAndroidPersistedAccount(win);
    if (nativeAccount) {
      if (target) {
        try {
          target.setItem(ACTIVE_AUTH_SESSION_KEY, JSON.stringify(nativeAccount));
        } catch {
          // Ignore quota errors
        }
      }
      return nativeAccount;
    }
  }

  return null;
}

export function loadSavedAuthAccounts(
  storage?: StorageLike,
  win?: Window
): PersistedAuthAccount[] {
  const target = getDefaultStorage(storage);
  const accounts: PersistedAuthAccount[] = [];

  if (target) {
    try {
      const raw = target.getItem(SAVED_AUTH_ACCOUNTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const valid = sanitizePersistedAuthAccount(item);
            if (valid) {
              accounts.push(valid);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  const active = loadActiveAuthSession(storage, win);
  if (active) {
    accounts.unshift(active);
  }

  const deduped: PersistedAuthAccount[] = [];
  const seenUids = new Set<string>();
  const seenEmails = new Set<string>();

  for (const acc of accounts) {
    const emailKey = acc.email ? acc.email.toLowerCase() : null;
    if (seenUids.has(acc.uid) || (emailKey && seenEmails.has(emailKey))) {
      continue;
    }
    seenUids.add(acc.uid);
    if (emailKey) seenEmails.add(emailKey);
    deduped.push(acc);
  }

  deduped.sort((a, b) => b.lastSignedInAt - a.lastSignedInAt);
  return deduped.slice(0, MAX_SAVED_AUTH_ACCOUNTS);
}

export function upsertSavedAuthAccount(
  account: PersistedAuthAccount,
  storage?: StorageLike,
  win?: Window
): PersistedAuthAccount[] {
  const valid = sanitizePersistedAuthAccount(account);
  if (!valid) return loadSavedAuthAccounts(storage, win);

  const existing = loadSavedAuthAccounts(storage, win);
  const emailLower = valid.email ? valid.email.toLowerCase() : null;

  // Preserve an existing real Firebase UID if the same email is re-selected from device picker
  const matchedExisting = existing.find(
    (item) =>
      item.uid === valid.uid ||
      (emailLower !== null && item.email !== null && item.email.toLowerCase() === emailLower)
  );

  const mergedAccount: PersistedAuthAccount = {
    uid:
      matchedExisting && !matchedExisting.uid.startsWith('g_') && valid.uid.startsWith('g_')
        ? matchedExisting.uid
        : valid.uid,
    email: valid.email ?? matchedExisting?.email ?? null,
    displayName: valid.displayName ?? matchedExisting?.displayName ?? null,
    photoURL: valid.photoURL ?? matchedExisting?.photoURL ?? null,
    emailVerified: valid.emailVerified,
    providerId:
      matchedExisting?.providerId === 'google.com' && valid.providerId === 'device-google'
        ? 'google.com'
        : valid.providerId,
    lastSignedInAt: valid.lastSignedInAt,
  };

  const filtered = existing.filter(
    (item) =>
      item.uid !== mergedAccount.uid &&
      !(emailLower !== null && item.email !== null && item.email.toLowerCase() === emailLower)
  );

  const nextList = [mergedAccount, ...filtered].slice(0, MAX_SAVED_AUTH_ACCOUNTS);
  const target = getDefaultStorage(storage);
  if (target) {
    try {
      target.setItem(SAVED_AUTH_ACCOUNTS_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore quota errors
    }
  }
  return nextList;
}

export function removeSavedAuthAccount(
  uidOrEmail: string,
  storage?: StorageLike
): PersistedAuthAccount[] {
  const key = uidOrEmail.trim().toLowerCase();
  const existing = loadSavedAuthAccounts(storage);
  const nextList = existing.filter(
    (item) =>
      item.uid.toLowerCase() !== key &&
      (item.email === null || item.email.toLowerCase() !== key)
  );
  const target = getDefaultStorage(storage);
  if (target) {
    try {
      target.setItem(SAVED_AUTH_ACCOUNTS_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore quota errors
    }
  }
  return nextList;
}

export function saveActiveAuthSession(
  account: PersistedAuthAccount,
  storage?: StorageLike,
  win?: Window
): PersistedAuthAccount {
  const valid = sanitizePersistedAuthAccount(account) ?? account;

  const list = upsertSavedAuthAccount(valid, storage, win);
  const canonical = list[0] ?? valid;

  const target = getDefaultStorage(storage);
  if (target) {
    try {
      target.setItem(ACTIVE_AUTH_SESSION_KEY, JSON.stringify(canonical));
    } catch {
      // Ignore quota errors
    }
  }
  if (!storage || win) {
    writeNativeAndroidPersistedAccount(canonical, win);
    writeNativeElectronPersistedAccount(canonical, win);
  }
  return canonical;
}

export function clearActiveAuthSession(storage?: StorageLike, win?: Window): void {
  const target = getDefaultStorage(storage);
  if (target) {
    try {
      target.removeItem(ACTIVE_AUTH_SESSION_KEY);
    } catch {
      // Ignore errors
    }
  }
  if (!storage || win) {
    writeNativeAndroidPersistedAccount(null, win);
    writeNativeElectronPersistedAccount(null, win);
  }
}

export function isNativeAndroidGooglePickerAvailable(win?: Window): boolean {
  const targetWin = getDefaultWindow(win);
  if (!targetWin) return false;
  return typeof targetWin.CrownlineAndroidIcon?.requestNativeGoogleSignIn === 'function';
}

export interface NativeAndroidGooglePickerResult {
  ok: boolean;
  account: PersistedAuthAccount | null;
  cancelled: boolean;
  error: string | null;
}

export function invokeNativeAndroidGooglePicker(
  win?: Window
): Promise<NativeAndroidGooglePickerResult> {
  const targetWin = getDefaultWindow(win);
  if (!targetWin || !isNativeAndroidGooglePickerAvailable(targetWin)) {
    return Promise.resolve({
      ok: false,
      account: null,
      cancelled: false,
      error: 'native_picker_unavailable',
    });
  }

  return new Promise<NativeAndroidGooglePickerResult>((resolve) => {
    let settled = false;
    const finish = (result: NativeAndroidGooglePickerResult) => {
      if (settled) return;
      settled = true;
      if (targetWin.__crownlineOnNativeGoogleAuth === handleCallback) {
        delete targetWin.__crownlineOnNativeGoogleAuth;
      }
      resolve(result);
    };

    const handleCallback = (payloadInput: string | Record<string, unknown>) => {
      try {
        const parsed = (
          typeof payloadInput === 'string' ? JSON.parse(payloadInput) : payloadInput
        ) as {
          ok?: boolean;
          cancelled?: boolean;
          email?: string;
          displayName?: string;
          photoUrl?: string | null;
          uid?: string;
          error?: string;
        };
        if (parsed.cancelled) {
          finish({ ok: false, account: null, cancelled: true, error: null });
          return;
        }
        if (parsed.ok && parsed.email) {
          const account = sanitizePersistedAuthAccount({
            uid: parsed.uid || buildDeterministicGoogleUid(parsed.email),
            email: parsed.email,
            displayName: parsed.displayName || deriveDisplayNameFromEmail(parsed.email),
            photoURL: parsed.photoUrl ?? null,
            emailVerified: true,
            providerId: 'device-google',
            lastSignedInAt: Date.now(),
          });
          if (account) {
            finish({ ok: true, account, cancelled: false, error: null });
            return;
          }
        }
        finish({
          ok: false,
          account: null,
          cancelled: false,
          error: parsed.error || 'native_picker_failed',
        });
      } catch {
        finish({ ok: false, account: null, cancelled: false, error: 'invalid_native_payload' });
      }
    };

    targetWin.__crownlineOnNativeGoogleAuth = handleCallback;

    try {
      const started = targetWin.CrownlineAndroidIcon?.requestNativeGoogleSignIn?.();
      if (!started) {
        finish({ ok: false, account: null, cancelled: false, error: 'native_picker_not_started' });
      }
    } catch (err) {
      finish({
        ok: false,
        account: null,
        cancelled: false,
        error: err instanceof Error ? err.message : 'native_picker_exception',
      });
    }
  });
}
