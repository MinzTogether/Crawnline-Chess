import React, { useEffect } from 'react';
import { Smartphone, Trash2, UserPlus, X } from 'lucide-react';
import type { PersistedAuthAccount } from '../utils/authSessionStorage';
import type { AppIconId } from '../utils/appIconCatalog';
import { AppLogoIcon } from './AppIcons';
import { useI18n } from '../i18n/LanguageContext';

interface GoogleAccountPickerModalProps {
  isOpen: boolean;
  accounts: PersistedAuthAccount[];
  hasNativeDevicePicker: boolean;
  authBusy: boolean;
  appIcon?: AppIconId;
  onSelectAccount: (account: PersistedAuthAccount) => void;
  onRemoveAccount: (uidOrEmail: string) => void;
  onPickFromNativeDevice: () => void;
  onUseAnotherAccount: () => void;
  onClose: () => void;
}

const GOOGLE_AVATAR_PALETTE = [
  '#E91E63',
  '#1A73E8',
  '#1E8E3E',
  '#F29900',
  '#9334E6',
  '#00897B',
  '#D93025',
  '#5C6BC0',
] as const;

function pickGoogleAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return GOOGLE_AVATAR_PALETTE[hash % GOOGLE_AVATAR_PALETTE.length];
}

export const GoogleAccountPickerModal: React.FC<GoogleAccountPickerModalProps> = ({
  isOpen,
  accounts,
  hasNativeDevicePicker,
  authBusy,
  appIcon = 'white-king',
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
      className="fixed inset-0 z-60 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto anim-modal-backdrop"
    >
      <div
        data-testid="google-account-picker-modal"
        className="relative w-full max-w-[460px] rounded-[24px] bg-white text-[#1f1f1f] shadow-[0_20px_50px_rgba(0,0,0,0.45)] px-6 pt-7 pb-4 flex flex-col anim-modal-card my-auto"
      >
        <button
          type="button"
          data-testid="google-picker-close"
          disabled={authBusy}
          onClick={onClose}
          aria-label={t('close')}
          className="absolute top-4 right-4 p-2 rounded-full text-[#5f6368] hover:text-[#1f1f1f] hover:bg-black/5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center px-4">
          <AppLogoIcon
            iconId={appIcon}
            className="w-12 h-12 rounded-[12px] shadow-xs shrink-0"
          />
          <h2
            id="google-picker-title"
            className="text-[22px] sm:text-[24px] font-normal tracking-normal text-[#1f1f1f] mt-3.5 leading-snug"
          >
            {t('googlePickerTitle')}
          </h2>
          <p className="text-[14px] font-normal text-[#1f1f1f] mt-1 leading-normal">
            {t('googlePickerSubtitle')}
          </p>
        </div>

        <div
          aria-label={t('googlePickerSavedOnDevice')}
          className="mt-5 flex flex-col divide-y divide-[#e0e3e7] border-t border-[#e0e3e7] max-h-[56vh] overflow-y-auto"
        >
          {accounts.map((acc) => {
            const initial = (acc.displayName || acc.email || 'G').trim().charAt(0).toUpperCase();
            const avatarColor = pickGoogleAvatarColor(acc.email || acc.displayName || acc.uid);
            return (
              <div
                key={acc.uid}
                data-testid={`saved-google-account-${acc.uid}`}
                className="flex items-center justify-between gap-2 py-3.5 px-2 hover:bg-[#f1f3f4] transition-colors"
              >
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => onSelectAccount(acc)}
                  className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-50"
                >
                  {acc.photoURL ? (
                    <img
                      src={acc.photoURL}
                      alt={acc.displayName || acc.email || 'Google Account'}
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: avatarColor }}
                      className="w-9 h-9 rounded-full text-white font-medium text-[16px] flex items-center justify-center shrink-0 select-none"
                    >
                      {initial}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium text-[#1f1f1f] leading-tight truncate">
                      {acc.displayName || acc.email || acc.uid}
                    </div>
                    {acc.email && (
                      <div className="text-[12px] text-[#5f6368] leading-tight truncate mt-0.5">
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
                  className="p-1.5 rounded-full text-[#5f6368] hover:text-[#d93025] hover:bg-[#d93025]/10 transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}

          {hasNativeDevicePicker && (
            <button
              type="button"
              data-testid="google-picker-device-btn"
              disabled={authBusy}
              onClick={onPickFromNativeDevice}
              className="w-full py-3.5 px-2 hover:bg-[#f1f3f4] transition-colors flex items-center gap-3.5 text-left cursor-pointer disabled:opacity-50"
            >
              <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#444746]">
                <Smartphone className="w-5 h-5" />
              </div>
              <span className="text-[14px] font-medium text-[#1f1f1f] truncate">
                {t('googlePickerPickFromDeviceBtn')}
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="google-picker-another-btn"
            disabled={authBusy}
            onClick={onUseAnotherAccount}
            className="w-full py-3.5 px-2 hover:bg-[#f1f3f4] transition-colors flex items-center gap-3.5 text-left cursor-pointer disabled:opacity-50"
          >
            <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-[#444746]">
              <UserPlus className="w-5 h-5" />
            </div>
            <span className="text-[14px] font-medium text-[#1f1f1f] truncate">
              {t('googlePickerUseAnotherBtn')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
