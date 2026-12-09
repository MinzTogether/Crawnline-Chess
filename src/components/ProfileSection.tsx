import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ChevronRight, Cloud, CloudOff, LogIn, LogOut, RefreshCw, Trash2, Upload, UserPlus } from 'lucide-react';
import {
  isValidAvatarDataUrl,
  MAX_AVATAR_DATA_URL_LENGTH,
  type PieceStyleId,
  type SavedMatch,
  type StorageWriteResult,
  type UserProfile,
} from '../types/preferences';
import type {
  AuthAccountSummary,
  CloudSyncStatus,
  PendingGuestMigrationInfo,
} from '../hooks/usePreferencesController';
import type { PersistedOpeningUnlock } from '../game/openingBook';
import type { BoardThemeId } from '../types/chess';
import { mapFirebaseAuthErrorKey, type AuthModalMode } from './AuthModal';
import { OpeningBookSection } from './OpeningBookSection';
import { useI18n } from '../i18n/LanguageContext';

const AVATAR_COLORS = ['#81B64C', '#5C9CE6', '#D99B3C', '#26C2A3', '#D96666', '#9C7EE6'];
const MAX_AVATAR_UPLOAD_BYTES = 10 * 1024 * 1024;

function processAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      reject(new Error('Please choose a valid raster image file (PNG, JPG, WebP, or GIF).'));
      return;
    }
    if (file.size > MAX_AVATAR_UPLOAD_BYTES) {
      reject(new Error('Image is too large (max 10 MB). Please choose a smaller photo.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (isValidAvatarDataUrl(src)) {
            resolve(src);
          } else {
            reject(new Error('Image could not be compressed safely for local storage.'));
          }
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let encoded = canvas.toDataURL('image/webp', 0.85);
        if (!isValidAvatarDataUrl(encoded) || encoded.length > MAX_AVATAR_DATA_URL_LENGTH) {
          encoded = canvas.toDataURL('image/jpeg', 0.82);
        }
        if (!isValidAvatarDataUrl(encoded)) {
          reject(new Error('Compressed image exceeded safe local storage size limits.'));
          return;
        }
        resolve(encoded);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export interface ProfileStatsSummary {
  total: number;
  wins: number;
  draws: number;
  losses: number;
  avgAcc: number | null;
  bestElo: number | null;
}

interface ProfileSectionProps {
  profile: UserProfile;
  safeDisplayName: string;
  profileInitials: string;
  profileStats: ProfileStatsSummary;
  savedMatches: SavedMatch[];
  onUpdateProfile: (patch: Partial<UserProfile>) => StorageWriteResult | void;
  onOpenMatchRating: (pgn?: string, title?: string) => void;
  authUser?: AuthAccountSummary | null;
  isEmailVerified?: boolean;
  verificationEmailSent?: boolean;
  pendingGuestMigration?: PendingGuestMigrationInfo | null;
  onAcceptGuestMigration?: () => Promise<void> | void;
  onDeclineGuestMigration?: () => void;
  onResendVerificationEmail?: () => Promise<boolean>;
  onRefreshVerificationStatus?: () => Promise<boolean>;
  authBusy?: boolean;
  authError?: string | null;
  cloudSyncStatus?: CloudSyncStatus;
  cloudSyncError?: string | null;
  onClearCloudSyncError?: () => void;
  onOpenAuthModal?: (mode: AuthModalMode) => void;
  onSignInWithGoogle?: () => void;
  onSignOutGoogle?: () => void;
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
  persistedOpeningUnlocks?: Record<string, PersistedOpeningUnlock>;
}

export const ProfileSection: React.FC<ProfileSectionProps> = ({
  profile,
  safeDisplayName,
  profileInitials,
  profileStats,
  savedMatches,
  onUpdateProfile,
  onOpenMatchRating,
  authUser = null,
  isEmailVerified = true,
  verificationEmailSent = false,
  pendingGuestMigration = null,
  onAcceptGuestMigration,
  onDeclineGuestMigration,
  onResendVerificationEmail,
  onRefreshVerificationStatus,
  authBusy = false,
  authError = null,
  cloudSyncStatus = 'local',
  cloudSyncError = null,
  onClearCloudSyncError,
  onOpenAuthModal,
  onSignInWithGoogle,
  onSignOutGoogle,
  boardTheme = 'tournament',
  pieceStyle = 'classic',
  persistedOpeningUnlocks,
}) => {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);
  const toastTimerRef = useRef<number | null>(null);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [avatarUploadError, setAvatarUploadError] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await processAvatarFile(file);
      if (!isMountedRef.current) return;
      const writeResult = onUpdateProfile({ avatarImage: dataUrl });
      if (writeResult && !writeResult.ok && writeResult.error === 'quota_exceeded') {
        setAvatarUploadError('Browser storage is full — could not save photo. Your existing profile and matches are safe.');
        return;
      }
      setAvatarUploadError(null);
    } catch (err) {
      if (!isMountedRef.current) return;
      setAvatarUploadError(err instanceof Error ? err.message : 'Failed to upload image.');
    }
  };

  const syncStatusLabel =
    cloudSyncStatus === 'synced'
      ? t('cloudStatusSynced')
      : cloudSyncStatus === 'syncing'
        ? t('cloudStatusSyncing')
        : cloudSyncStatus === 'unverified'
          ? t('cloudStatusUnverified')
          : cloudSyncStatus === 'error'
            ? t('cloudStatusError')
            : t('cloudStatusLocal');

  const guestSummaryParts = pendingGuestMigration
    ? [
        pendingGuestMigration.hasCustomProfile
          ? t('guestMigrationItemProfile', { name: pendingGuestMigration.guestDisplayName })
          : null,
        pendingGuestMigration.hasCustomPreferences ? t('guestMigrationItemSettings') : null,
        pendingGuestMigration.hasMatches
          ? t('guestMigrationItemMatches', { count: pendingGuestMigration.guestMatchCount })
          : null,
      ].filter(Boolean)
    : [];

  return (
    <div
      key="hub-profile"
      className="hub-content-pad max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 flex flex-col gap-6 anim-view-enter"
      data-testid="profile-view"
    >
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--app-text)]">
          {t('profileTitle')}
        </h1>
        <p className="text-sm text-[var(--app-text-muted)] mt-1">{t('profileSubtitle')}</p>
      </div>

      <section
        data-testid="cloud-account-card"
        style={{ '--stagger': 0 } as React.CSSProperties}
        className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 anim-card-stagger"
      >
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-extrabold text-[var(--app-text)]">{t('cloudAccountHeading')}</h2>
            <span
              data-testid="cloud-sync-status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                cloudSyncStatus === 'synced'
                  ? 'bg-[var(--app-accent)]/15 text-[var(--app-accent)] border-[var(--app-accent)]/35'
                  : cloudSyncStatus === 'syncing'
                    ? 'bg-[#5C9CE6]/15 text-[#5C9CE6] border-[#5C9CE6]/35'
                    : cloudSyncStatus === 'unverified'
                      ? 'bg-[#D99B3C]/15 text-[#D99B3C] border-[#D99B3C]/35'
                      : cloudSyncStatus === 'error'
                        ? 'bg-[#E04F4F]/15 text-[#E04F4F] border-[#E04F4F]/35'
                        : 'bg-[var(--app-surface-2)] text-[var(--app-text-muted)] border-[var(--app-border-strong)]'
              }`}
            >
              {cloudSyncStatus === 'synced' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : cloudSyncStatus === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
              ) : cloudSyncStatus === 'error' || cloudSyncStatus === 'unverified' ? (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Cloud className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{syncStatusLabel}</span>
            </span>
          </div>

          <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">
            {authUser ? t('cloudAccountSignedInDesc') : t('cloudAccountSignedOutDesc')}
          </p>

          {authUser && (
            <div
              data-testid="google-user-email"
              className="text-xs font-mono font-semibold text-[var(--app-text)] truncate"
            >
              {authUser.email ?? authUser.displayName ?? authUser.uid}
            </div>
          )}

          {authError && (
            <p data-testid="google-auth-error" className="text-xs text-[#E04F4F] font-semibold anim-soft-pop">
              {authError.toLowerCase().includes('auth/')
                ? t(mapFirebaseAuthErrorKey(authError))
                : authError}
            </p>
          )}

          {cloudSyncError && (
            <div
              data-testid="cloud-sync-error-banner"
              className="flex items-center justify-between gap-2 rounded-lg bg-[#E04F4F]/10 border border-[#E04F4F]/30 px-2.5 py-1.5 text-xs text-[#E04F4F] font-semibold anim-soft-pop"
            >
              <span className="truncate">{cloudSyncError}</span>
              {onClearCloudSyncError && (
                <button
                  type="button"
                  data-testid="dismiss-cloud-sync-error-btn"
                  onClick={() => onClearCloudSyncError()}
                  className="text-[11px] font-bold underline cursor-pointer shrink-0"
                >
                  {t('dismissBtn')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="shrink-0 flex flex-wrap items-center gap-2">
          {authUser ? (
            <button
              type="button"
              data-testid="google-signout-btn"
              disabled={authBusy}
              onClick={() => onSignOutGoogle?.()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-extrabold text-[var(--app-text)] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
            >
              <LogOut className="w-3.5 h-3.5 text-[var(--app-text-muted)]" />
              <span>{t('signOutGoogle')}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                data-testid="profile-open-signin-btn"
                disabled={authBusy}
                onClick={() => onOpenAuthModal?.('signin')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('authSignInBtn')}</span>
              </button>

              <button
                type="button"
                data-testid="profile-open-signup-btn"
                disabled={authBusy}
                onClick={() => onOpenAuthModal?.('signup')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-extrabold text-[var(--app-text)] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
              >
                <UserPlus className="w-3.5 h-3.5 text-[var(--app-accent)]" />
                <span>{t('authSignUpBtn')}</span>
              </button>

              <button
                type="button"
                data-testid="google-signin-btn"
                disabled={authBusy}
                onClick={() => onSignInWithGoogle?.()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-extrabold text-[var(--app-text)] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
                  />
                </svg>
                <span>{authBusy ? t('signingIn') : t('signInWithGoogle')}</span>
              </button>
            </>
          )}
        </div>
      </section>

      {authUser && !isEmailVerified && (
        <section
          data-testid="email-verification-banner"
          className="bg-[#D99B3C]/12 border border-[#D99B3C]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 anim-soft-pop"
        >
          <div className="flex flex-col gap-1 min-w-0">
            <h3 className="text-xs font-extrabold text-[#D99B3C]">
              {t('emailVerifyTitle')}
            </h3>
            <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">
              {verificationEmailSent
                ? t('emailVerifySentDesc', { email: authUser.email ?? 'email' })
                : t('emailVerifyPendingDesc', { email: authUser.email ?? 'email' })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="resend-verification-btn"
              disabled={authBusy}
              onClick={() => {
                void onResendVerificationEmail?.();
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-bold text-[var(--app-text)] cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
            >
              {t('emailVerifyResendBtn')}
            </button>
            <button
              type="button"
              data-testid="refresh-verification-btn"
              disabled={authBusy}
              onClick={() => {
                void onRefreshVerificationStatus?.();
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
            >
              {t('emailVerifyRefreshBtn')}
            </button>
          </div>
        </section>
      )}

      {authUser && pendingGuestMigration && (
        <section
          data-testid="guest-migration-consent-banner"
          className="bg-[var(--app-surface)] border border-[var(--app-accent)]/45 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 anim-soft-pop"
        >
          <div className="flex flex-col gap-1 min-w-0">
            <h3 className="text-xs font-extrabold text-[var(--app-accent)]">
              {t('guestMigrationTitle')}
            </h3>
            <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">
              {t('guestMigrationDesc', { summary: guestSummaryParts.join(', ') })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="decline-guest-migration-btn"
              disabled={authBusy}
              onClick={() => onDeclineGuestMigration?.()}
              className="px-3 py-1.5 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-bold text-[var(--app-text)] cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
            >
              {t('guestMigrationKeepSeparateBtn')}
            </button>
            <button
              type="button"
              data-testid="accept-guest-migration-btn"
              disabled={authBusy}
              onClick={() => {
                void onAcceptGuestMigration?.();
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
            >
              {t('guestMigrationImportBtn')}
            </button>
          </div>
        </section>
      )}

      <section
        style={{ '--stagger': 1 } as React.CSSProperties}
        className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col md:flex-row gap-6 items-start anim-card-stagger"
      >
        <div className="flex flex-col items-center gap-3 shrink-0 w-full md:w-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            aria-label={t('uploadPhoto')}
            onChange={handleAvatarFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title={t('uploadPhoto')}
            className="relative group w-24 h-24 rounded-2xl overflow-hidden shadow-md border border-[var(--app-border-strong)] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)] anim-interactive"
          >
            {profile.avatarImage ? (
              <img
                src={profile.avatarImage}
                alt={safeDisplayName}
                data-testid="profile-avatar-img"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center text-2xl font-extrabold text-[#12160D]"
                style={{ backgroundColor: profile.avatarColor }}
              >
                {profileInitials}
              </div>
            )}
            <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-white text-[11px] font-bold">
              <Camera className="w-5 h-5" />
              <span>{t('changePhoto')}</span>
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-semibold text-[var(--app-text)] transition-colors cursor-pointer whitespace-nowrap anim-interactive"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--app-accent)]" />
              <span>{t('uploadPhoto')}</span>
            </button>
            {profile.avatarImage && (
              <button
                type="button"
                aria-label={t('removePhoto')}
                title={t('removePhoto')}
                onClick={() => {
                  onUpdateProfile({ avatarImage: null });
                  setAvatarUploadError(null);
                }}
                className="p-1.5 rounded-lg bg-[var(--app-surface-2)] hover:bg-[#C94A4A]/20 border border-[var(--app-border-strong)] text-[var(--app-text-muted)] hover:text-[#E04F4F] transition-colors cursor-pointer anim-interactive"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {avatarUploadError && (
            <p className="text-[11px] text-[#E04F4F] text-center max-w-[160px] anim-soft-pop">{avatarUploadError}</p>
          )}

          {!profile.avatarImage && (
            <div className="flex items-center gap-1.5">
              {AVATAR_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Select avatar color ${hex}`}
                  onClick={() => onUpdateProfile({ avatarColor: hex })}
                  className={`w-5 h-5 rounded-full cursor-pointer border-2 anim-interactive ${
                    profile.avatarColor === hex ? 'border-[var(--app-text)] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateProfile({
              displayName: profile.displayName.trim() || 'Player',
              title: profile.title.trim() || 'Club Player',
            });
            setProfileSavedToast(true);
            if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = window.setTimeout(() => {
              toastTimerRef.current = null;
              setProfileSavedToast(false);
            }, 1800);
          }}
          className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor="profile-name" className="text-xs font-bold text-[var(--app-text-muted)]">
              {t('displayNameLabel')}
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={40}
              placeholder={t('displayNamePlaceholder')}
              value={profile.displayName}
              onChange={(e) => onUpdateProfile({ displayName: e.target.value })}
              onBlur={() => {
                if (!profile.displayName.trim()) {
                  onUpdateProfile({ displayName: 'Player' });
                }
              }}
              className="rounded-lg bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none px-3 py-2 text-sm font-semibold text-[var(--app-text)] anim-input"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="profile-title" className="text-xs font-bold text-[var(--app-text-muted)]">
              {t('playerTitleLabel')}
            </label>
            <input
              id="profile-title"
              type="text"
              value={profile.title}
              onChange={(e) => onUpdateProfile({ title: e.target.value })}
              className="rounded-lg bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none px-3 py-2 text-sm text-[var(--app-text)] anim-input"
            />
          </div>

          <div className="sm:col-span-2 flex flex-col gap-1.5">
            <label htmlFor="profile-bio" className="text-xs font-bold text-[var(--app-text-muted)]">
              {t('bioLabel')}
            </label>
            <input
              id="profile-bio"
              type="text"
              value={profile.bio}
              onChange={(e) => onUpdateProfile({ bio: e.target.value })}
              className="rounded-lg bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none px-3 py-2 text-sm text-[var(--app-text)] anim-input"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-between">
            <span className="text-xs text-[var(--app-accent)] font-semibold">
              {profileSavedToast ? (
                <span className="inline-block anim-soft-pop">{t('profileSavedLocally')}</span>
              ) : (
                ''
              )}
            </span>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold cursor-pointer anim-interactive"
            >
              {t('saveProfile')}
            </button>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: t('matchesPlayed'), value: String(profileStats.total) },
          {
            label: t('recordWDL'),
            value: `${profileStats.wins}-${profileStats.draws}-${profileStats.losses}`,
          },
          {
            label: t('avgAccuracy'),
            value: profileStats.avgAcc !== null ? `${profileStats.avgAcc}%` : '—',
          },
          {
            label: t('peakGameElo'),
            value: profileStats.bestElo !== null ? String(profileStats.bestElo) : '—',
          },
        ].map((stat, idx) => (
          <div
            key={stat.label}
            style={{ '--stagger': idx + 2 } as React.CSSProperties}
            className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 anim-card-stagger"
          >
            <div className="text-xs text-[var(--app-text-muted)]">{stat.label}</div>
            <div className="text-2xl font-mono font-extrabold tabular-nums text-[var(--app-text)] mt-1">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      <OpeningBookSection
        savedMatches={savedMatches}
        activeUid={authUser?.uid ?? null}
        persistedUnlocks={persistedOpeningUnlocks}
        boardTheme={boardTheme}
        pieceStyle={pieceStyle}
        onExploreOpening={(pgn, title) => onOpenMatchRating(pgn, title)}
      />

      <section
        style={{ '--stagger': 6 } as React.CSSProperties}
        className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-3 anim-card-stagger"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--app-text)]">{t('matchHistory')}</h2>
          {savedMatches.length > 0 && (
            <span className="text-xs text-[var(--app-text-muted)]">{t('clickToRateHint')}</span>
          )}
        </div>
        {savedMatches.length === 0 ? (
          <div
            data-testid="profile-history-empty"
            className="py-6 text-center text-xs text-[var(--app-text-muted)] leading-relaxed"
          >
            {t('noMatchesYet')}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--app-border)]">
            {savedMatches.map((m) => (
              <div
                key={m.id}
                className="py-3 px-2 -mx-2 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 group anim-row-hover"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--app-text)] truncate">
                    {m.whiteName} vs {m.blackName}
                  </div>
                  <div className="text-xs text-[var(--app-text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 font-mono tabular-nums">
                    <span className="font-bold text-[var(--app-text)]">{m.result}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{m.reason}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{m.openingName}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {m.movesCount} {t('movesUnit')}
                    </span>
                    {(() => {
                      const displayEstElo = m.userSide === 'b' ? m.blackGameElo : m.whiteGameElo;
                      if (typeof displayEstElo !== 'number' || !Number.isFinite(displayEstElo)) return null;
                      return (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--app-accent)]">
                            {t('estEloPrefix')} {displayEstElo} Elo
                          </span>
                        </>
                      );
                    })()}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenMatchRating(m.pgn, `${m.whiteName} vs ${m.blackName}`)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer anim-interactive"
                >
                  <span>{t('rateMatch')}</span>
                  <ChevronRight className="w-3.5 h-3.5 anim-chevron-nudge" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
