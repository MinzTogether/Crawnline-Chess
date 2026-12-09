import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import type { AppIconId } from '../types/preferences';
import { useI18n } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';
import { AppLogoIcon } from './AppIcons';

export type AuthModalMode = 'signin' | 'signup' | 'reset';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function mapFirebaseAuthErrorKey(codeOrMessage: string): TranslationKey {
  const lower = codeOrMessage.toLowerCase();
  if (
    lower.includes('auth/invalid-credential') ||
    lower.includes('auth/wrong-password') ||
    lower.includes('auth/user-not-found')
  ) {
    return 'authErrorInvalidCredential';
  }
  if (lower.includes('auth/invalid-email')) {
    return 'authErrorInvalidEmail';
  }
  if (lower.includes('auth/email-already-in-use')) {
    return 'authErrorEmailInUse';
  }
  if (lower.includes('auth/weak-password')) {
    return 'authErrorWeakPassword';
  }
  if (lower.includes('auth/too-many-requests')) {
    return 'authErrorTooManyRequests';
  }
  if (lower.includes('auth/operation-not-allowed')) {
    return 'authErrorOperationNotAllowed';
  }
  if (lower.includes('auth/unauthorized-domain')) {
    return 'authErrorUnauthorizedDomain';
  }
  if (
    lower.includes('auth/popup-blocked') ||
    lower.includes('auth/operation-not-supported-in-this-environment')
  ) {
    return 'authErrorPopupBlocked';
  }
  if (lower.includes('auth/network-request-failed')) {
    return 'authErrorNetworkFailed';
  }
  return 'authErrorGeneric';
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: AuthModalMode;
  appIcon: AppIconId;
  defaultDisplayName?: string;
  authBusy: boolean;
  authError: string | null;
  onClearError: () => void;
  onClose: () => void;
  onSignInWithGoogle: () => Promise<boolean>;
  onSignInWithEmail: (email: string, password: string) => Promise<boolean>;
  onRegisterWithEmail: (displayName: string, email: string, password: string) => Promise<boolean>;
  onResetPassword: (email: string) => Promise<boolean>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'signin',
  appIcon,
  defaultDisplayName = '',
  authBusy,
  authError,
  onClearError,
  onClose,
  onSignInWithGoogle,
  onSignInWithEmail,
  onRegisterWithEmail,
  onResetPassword,
}) => {
  const { t } = useI18n();
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localErrorKey, setLocalErrorKey] = useState<TranslationKey | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setLocalErrorKey(null);
      setResetEmailSent(false);
      onClearError();
    }
  }, [isOpen, initialMode, onClearError]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !authBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, authBusy, onClose]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setLocalErrorKey(null);
    setResetEmailSent(false);
    onClearError();
  };

  const handleGoogleClick = async () => {
    setLocalErrorKey(null);
    setResetEmailSent(false);
    onClearError();
    const ok = await onSignInWithGoogle();
    if (ok) {
      onClose();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErrorKey(null);
    setResetEmailSent(false);
    onClearError();

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setLocalErrorKey('authErrorInvalidEmail');
      return;
    }

    if (mode === 'reset') {
      const ok = await onResetPassword(trimmedEmail);
      if (ok) {
        setResetEmailSent(true);
      }
      return;
    }

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setLocalErrorKey('authErrorDisplayNameRequired');
        return;
      }
      if (password.length < 6) {
        setLocalErrorKey('authErrorPasswordShort');
        return;
      }
      if (password !== confirmPassword) {
        setLocalErrorKey('authErrorPasswordMismatch');
        return;
      }
      const ok = await onRegisterWithEmail(displayName.trim(), trimmedEmail, password);
      if (ok) {
        onClose();
      }
      return;
    }

    if (password.length < 6) {
      setLocalErrorKey('authErrorPasswordShort');
      return;
    }
    const ok = await onSignInWithEmail(trimmedEmail, password);
    if (ok) {
      onClose();
    }
  };

  const activeErrorText = localErrorKey
    ? t(localErrorKey)
    : authError
      ? t(mapFirebaseAuthErrorKey(authError))
      : null;

  const modalTitle =
    mode === 'signup'
      ? t('authModalSignUpTitle')
      : mode === 'reset'
        ? t('authModalResetTitle')
        : t('authModalSignInTitle');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      data-testid="auth-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !authBusy) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto anim-modal-backdrop"
    >
      <div
        data-testid="auth-modal"
        className="w-full max-w-[440px] rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border-strong)] shadow-2xl p-6 flex flex-col gap-5 anim-modal-card my-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AppLogoIcon iconId={appIcon} className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <h2
                id="auth-modal-title"
                data-testid="auth-modal-heading"
                className="text-lg font-extrabold tracking-tight text-[var(--app-text)] leading-tight"
              >
                {modalTitle}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)] mt-0.5 leading-relaxed">
                {t('authModalSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="auth-modal-close"
            disabled={authBusy}
            onClick={onClose}
            aria-label={t('close')}
            className="p-1.5 rounded-lg text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-2)] transition-colors cursor-pointer shrink-0 anim-interactive"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode !== 'reset' ? (
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              data-testid="auth-tab-signin"
              disabled={authBusy}
              onClick={() => switchMode('signin')}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap anim-interactive ${
                mode === 'signin'
                  ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-xs border border-[var(--app-border-strong)]'
                  : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] border border-transparent'
              }`}
            >
              {t('authTabSignIn')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              data-testid="auth-tab-signup"
              disabled={authBusy}
              onClick={() => switchMode('signup')}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap anim-interactive ${
                mode === 'signup'
                  ? 'bg-[var(--app-surface)] text-[var(--app-text)] shadow-xs border border-[var(--app-border-strong)]'
                  : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] border border-transparent'
              }`}
            >
              {t('authTabSignUp')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="auth-back-to-signin"
            disabled={authBusy}
            onClick={() => switchMode('signin')}
            className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer anim-interactive"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('authBackToSignInBtn')}</span>
          </button>
        )}

        {activeErrorText && (
          <div
            data-testid="auth-modal-error"
            className="rounded-xl bg-[#E04F4F]/12 border border-[#E04F4F]/35 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#F27474] font-semibold anim-soft-pop"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E04F4F]" />
            <span className="leading-relaxed">{activeErrorText}</span>
          </div>
        )}

        {resetEmailSent && (
          <div
            data-testid="auth-reset-success"
            className="rounded-xl bg-[var(--app-accent)]/15 border border-[var(--app-accent)]/35 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[var(--app-accent)] font-semibold anim-soft-pop"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{t('authResetEmailSent')}</span>
          </div>
        )}

        <form key={mode} onSubmit={handleSubmit} className="flex flex-col gap-3.5 anim-panel-fade" noValidate>
          {mode === 'signup' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-display-name" className="text-xs font-bold text-[var(--app-text-muted)]">
                {t('authDisplayNameLabel')}
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-display-name"
                  data-testid="auth-input-name"
                  type="text"
                  maxLength={40}
                  autoComplete="name"
                  disabled={authBusy}
                  placeholder={t('authDisplayNamePlaceholder')}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none pl-9 pr-3 py-2.5 text-sm font-semibold text-[var(--app-text)] anim-input"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-email" className="text-xs font-bold text-[var(--app-text-muted)]">
              {t('authEmailLabel')}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                data-testid="auth-input-email"
                type="email"
                autoComplete="email"
                disabled={authBusy}
                placeholder={t('authEmailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none pl-9 pr-3 py-2.5 text-sm text-[var(--app-text)] anim-input"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="auth-password" className="text-xs font-bold text-[var(--app-text-muted)]">
                  {t('authPasswordLabel')}
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    data-testid="auth-forgot-password-btn"
                    disabled={authBusy}
                    onClick={() => switchMode('reset')}
                    className="text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
                  >
                    {t('authForgotPasswordBtn')}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  data-testid="auth-input-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  disabled={authBusy}
                  placeholder={t('authPasswordPlaceholder')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none pl-9 pr-10 py-2.5 text-sm text-[var(--app-text)] anim-input"
                />
                <button
                  type="button"
                  data-testid="auth-toggle-password"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t('authHidePassword') : t('authShowPassword')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer anim-interactive"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {mode === 'signup' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-confirm-password" className="text-xs font-bold text-[var(--app-text-muted)]">
                {t('authConfirmPasswordLabel')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--app-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-confirm-password"
                  data-testid="auth-input-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={authBusy}
                  placeholder={t('authConfirmPasswordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] focus:border-[var(--app-accent)] focus:outline-none pl-9 pr-10 py-2.5 text-sm text-[var(--app-text)] anim-input"
                />
                <button
                  type="button"
                  data-testid="auth-toggle-confirm-password"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? t('authHidePassword') : t('authShowPassword')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer anim-interactive"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            data-testid="auth-submit-btn"
            disabled={authBusy}
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-sm font-extrabold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap mt-1 anim-interactive"
          >
            {mode === 'signup' ? (
              <UserPlus className="w-4 h-4" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>
              {authBusy
                ? t('signingIn')
                : mode === 'signup'
                  ? t('authSubmitSignUp')
                  : mode === 'reset'
                    ? t('authSubmitReset')
                    : t('authSubmitSignIn')}
            </span>
          </button>
        </form>

        {mode !== 'reset' && (
          <>
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--app-border)]" />
              <span className="text-[11px] font-semibold text-[var(--app-text-muted)]">
                {t('authOrContinueWith')}
              </span>
              <div className="h-px flex-1 bg-[var(--app-border)]" />
            </div>

            <button
              type="button"
              data-testid="auth-google-btn"
              disabled={authBusy}
              onClick={handleGoogleClick}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-extrabold text-[var(--app-text)] transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 whitespace-nowrap anim-interactive"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
                />
              </svg>
              <span>{t('signInWithGoogle')}</span>
            </button>
          </>
        )}

        <div className="pt-2 border-t border-[var(--app-border)] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
          {mode === 'signin' ? (
            <div className="flex items-center gap-1.5 text-[var(--app-text-muted)]">
              <span>{t('authSwitchToSignUpPrompt')}</span>
              <button
                type="button"
                data-testid="auth-switch-to-signup"
                onClick={() => switchMode('signup')}
                className="font-extrabold text-[var(--app-accent)] hover:underline cursor-pointer"
              >
                {t('authTabSignUp')}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[var(--app-text-muted)]">
              <span>{t('authSwitchToSignInPrompt')}</span>
              <button
                type="button"
                data-testid="auth-switch-to-signin"
                onClick={() => switchMode('signin')}
                className="font-extrabold text-[var(--app-accent)] hover:underline cursor-pointer"
              >
                {t('authTabSignIn')}
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="auth-guest-btn"
            disabled={authBusy}
            onClick={onClose}
            className="text-[11px] font-semibold text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer"
          >
            {t('authContinueAsGuest')}
          </button>
        </div>
      </div>
    </div>
  );
};
