import React, { useEffect } from 'react';
import { Smartphone, Trash2, UserPlus, X } from 'lucide-react';
import type { PersistedAuthAccount } from '../utils/authSessionStorage';
import { useI18n } from '../i18n/LanguageContext';

interface GoogleAccountPickerModalProps {
  isOpen: boolean;
  accounts: PersistedAuthAccount[];
  hasNativeDevicePicker: boolean;
  authBusy: boolean;
  onSelectAccount: (account: PersistedAuthAccount) => void;
  onRemoveAccount: (uidOrEmail: string) => void;
  onPickFromNativeDevice: () => void;
  onUseAnotherAccount: () => void;
  onClose: () => void;
}

export const GoogleAccountPickerModal: React.FC<GoogleAccountPickerModalProps> = ({
  isOpen,
  accounts,
  hasNativeDevicePicker,
  authBusy,
  onSelectAccount,
  onRemoveAccount,
  onPickFromNativeDevice,
  onUseAnotherAccount,
  onClose,
}) => {
  const { t } = useI18n();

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-picker-title"
      data-testid="google-account-picker-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !authBusy) {
          onClose();
        }
      }}
      className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto anim-modal-backdrop"
    >
      <div
        data-testid="google-account-picker-modal"
        className="w-full max-w-[420px] rounded-2xl bg-[var(--app-surface)] border border-[var(--app-border-strong)] shadow-2xl p-5 flex flex-col gap-4 anim-modal-card my-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border-strong)] flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h2
                id="google-picker-title"
                className="text-base font-extrabold tracking-tight text-[var(--app-text)] leading-tight"
              >
                {t('googlePickerTitle')}
              </h2>
              <p className="text-xs text-[var(--app-text-muted)] mt-0.5 leading-relaxed">
                {t('googlePickerSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="google-picker-close"
            disabled={authBusy}
            onClick={onClose}
            aria-label={t('close')}
            className="p-1.5 rounded-lg text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-2)] transition-colors cursor-pointer shrink-0 anim-interactive"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {accounts.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--app-text-muted)] px-1">
              {t('googlePickerSavedOnDevice')}
            </span>

            <div className="flex flex-col divide-y divide-[var(--app-border)] rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-surface-2)] overflow-hidden">
              {accounts.map((acc) => {
                const initial = (acc.displayName || acc.email || 'G').trim().charAt(0).toUpperCase();
                return (
                  <div
                    key={acc.uid}
                    data-testid={`saved-google-account-${acc.uid}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-3 hover:bg-[var(--app-surface-hover)] transition-colors"
                  >
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => onSelectAccount(acc)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-50"
                    >
                      {acc.photoURL ? (
                        <img
                          src={acc.photoURL}
                          alt={acc.displayName || acc.email || 'Google Account'}
                          className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--app-border-strong)]"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[var(--app-accent)] text-[var(--app-accent-fg)] font-extrabold text-sm flex items-center justify-center shrink-0">
                          {initial}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-[var(--app-text)] truncate">
                          {acc.displayName || acc.email || acc.uid}
                        </div>
                        {acc.email && (
                          <div className="text-[11px] text-[var(--app-text-muted)] font-mono truncate">
                            {acc.email}
                          </div>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveAccount(acc.email || acc.uid);
                      }}
                      aria-label={t('googlePickerRemoveAccountAria')}
                      className="p-1.5 rounded-lg text-[var(--app-text-muted)] hover:text-[#E04F4F] hover:bg-[#E04F4F]/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {hasNativeDevicePicker && (
            <button
              type="button"
              data-testid="google-picker-device-btn"
              disabled={authBusy}
              onClick={onPickFromNativeDevice}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 anim-interactive"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>{t('googlePickerPickFromDeviceBtn')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="google-picker-another-btn"
            disabled={authBusy}
            onClick={onUseAnotherAccount}
            className="w-full py-2.5 px-3.5 rounded-xl bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border-strong)] text-xs font-bold text-[var(--app-text)] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 anim-interactive"
          >
            <UserPlus className="w-4 h-4 shrink-0 text-[var(--app-accent)]" />
            <span>{t('googlePickerUseAnotherBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
