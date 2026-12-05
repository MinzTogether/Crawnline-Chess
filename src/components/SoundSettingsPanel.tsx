import React from 'react';
import { Check, Volume2, VolumeX, Play } from 'lucide-react';
import type { AppPreferences, SoundPackId } from '../types/preferences';
import { useI18n } from '../i18n/LanguageContext';
import { SOUND_PACKS, type ChessSoundType } from '../utils/soundConfig';
import { previewSoundEvent, previewSoundPack } from '../utils/sound';

interface SoundSettingsPanelProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
}

export const SoundSettingsPanel: React.FC<SoundSettingsPanelProps> = ({
  preferences,
  onUpdatePreferences,
}) => {
  const { t } = useI18n();

  const soundboardItems: Array<{ type: ChessSoundType; label: string }> = [
    { type: 'matchStart', label: t('soundEventStart') },
    { type: 'move', label: t('soundEventMove') },
    { type: 'capture', label: t('soundEventCapture') },
    { type: 'castle', label: t('soundEventCastle') },
    { type: 'check', label: t('soundEventCheck') },
    { type: 'promote', label: t('soundEventPromote') },
    { type: 'checkmate', label: t('soundEventCheckmate') },
    { type: 'lowTime', label: t('soundEventLowTime') },
  ];

  const channelSwitches = [
    {
      id: 'move-capture',
      label: t('soundChannelMove'),
      checked: preferences.soundMoveCapture,
      toggle: () => onUpdatePreferences({ soundMoveCapture: !preferences.soundMoveCapture }),
    },
    {
      id: 'check-alerts',
      label: t('soundChannelCheck'),
      checked: preferences.soundCheckAlerts,
      toggle: () => onUpdatePreferences({ soundCheckAlerts: !preferences.soundCheckAlerts }),
    },
    {
      id: 'match-events',
      label: t('soundChannelMatch'),
      checked: preferences.soundMatchEvents,
      toggle: () => onUpdatePreferences({ soundMatchEvents: !preferences.soundMatchEvents }),
    },
    {
      id: 'clock-alerts',
      label: t('soundChannelClock'),
      checked: preferences.soundClockAlerts,
      toggle: () => onUpdatePreferences({ soundClockAlerts: !preferences.soundClockAlerts }),
    },
    {
      id: 'ui-cues',
      label: t('soundChannelUi'),
      checked: preferences.soundUiCues,
      toggle: () => onUpdatePreferences({ soundUiCues: !preferences.soundUiCues }),
    },
  ];

  const handleSelectPack = (packId: SoundPackId) => {
    onUpdatePreferences({ soundPack: packId, muted: false });
    previewSoundPack(packId, preferences.soundVolume);
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            type="button"
            role="switch"
            data-testid="sound-master-toggle"
            aria-checked={!preferences.muted}
            onClick={() => {
              const nextMuted = !preferences.muted;
              onUpdatePreferences({ muted: nextMuted });
              if (!nextMuted) {
                previewSoundEvent('move', preferences.soundPack, preferences.soundVolume);
              }
            }}
            className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] hover:border-[var(--app-border-strong)] transition-colors cursor-pointer sm:min-w-[260px] anim-interactive"
          >
            <span className="inline-flex items-center gap-2.5 text-xs font-bold text-[var(--app-text)]">
              {preferences.muted ? (
                <VolumeX className="w-4 h-4 text-[var(--app-text-muted)]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[var(--app-accent)]" />
              )}
              <span>{t('toggleSounds')}</span>
            </span>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                !preferences.muted ? 'bg-[var(--app-accent)]' : 'bg-black/30'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                  !preferences.muted ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="pref-sound-volume-slider" className="text-xs font-bold text-[var(--app-text)]">
                {t('soundVolumeLabel')}
              </label>
              <span
                data-testid="sound-volume-value"
                className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
              >
                {preferences.muted ? '0%' : `${preferences.soundVolume}%`}
              </span>
            </div>
            <input
              id="pref-sound-volume-slider"
              data-testid="sound-volume-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={preferences.muted}
              value={preferences.soundVolume}
              onChange={(e) => onUpdatePreferences({ soundVolume: Number(e.target.value) })}
              onPointerUp={() => {
                if (!preferences.muted && preferences.soundVolume > 0) {
                  previewSoundEvent('move', preferences.soundPack, preferences.soundVolume);
                }
              }}
              className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
            {t('soundPackHeading')} ({SOUND_PACKS.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SOUND_PACKS.map((pack) => {
            const active = preferences.soundPack === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                data-testid={`sound-pack-card-${pack.id}`}
                aria-pressed={active}
                onClick={() => handleSelectPack(pack.id)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-2 anim-interactive ${
                  active
                    ? 'bg-[var(--app-surface-2)] border-[var(--app-accent)] ring-1 ring-[var(--app-accent)]'
                    : 'bg-[var(--app-surface)] border-[var(--app-border)] hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--app-text)]">{pack.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--app-surface-2)] border border-[var(--app-border)] text-[10px] font-bold text-[var(--app-text-muted)]">
                      {pack.badge}
                    </span>
                    {active && <Check className="w-4 h-4 text-[var(--app-accent)]" />}
                  </div>
                </div>
                <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">{pack.tagline}</p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-3">
        <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
          {t('soundTesterHeading')}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {soundboardItems.map((item) => (
            <button
              key={item.type}
              type="button"
              data-testid={`sound-preview-${item.type}`}
              onClick={() => previewSoundEvent(item.type, preferences.soundPack, preferences.soundVolume)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] hover:border-[var(--app-accent)] text-xs font-semibold text-[var(--app-text)] transition-colors cursor-pointer anim-interactive"
            >
              <Play className="w-3 h-3 text-[var(--app-accent)] shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-3">
        <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
          {t('soundChannelsHeading')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {channelSwitches.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="switch"
              data-testid={`sound-channel-${opt.id}`}
              aria-checked={opt.checked && !preferences.muted}
              disabled={preferences.muted}
              onClick={opt.toggle}
              className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] hover:border-[var(--app-border-strong)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed anim-interactive"
            >
              <span className="text-xs font-semibold text-[var(--app-text)] text-left">{opt.label}</span>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  opt.checked && !preferences.muted ? 'bg-[var(--app-accent)]' : 'bg-black/30'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                    opt.checked && !preferences.muted ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
