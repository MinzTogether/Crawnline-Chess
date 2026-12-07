import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Crown,
  ExternalLink,
  Globe,
  Grid2x2,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { BOARD_THEMES, type BoardThemeCategory, type BoardThemeId } from '../types/chess';
import {
  APP_THEMES,
  DEFAULT_PREFERENCES,
  PIECE_STYLES,
  type AnimationLevelId,
  type AppPreferences,
  type PieceAnimationTypeId,
  type PieceStyleId,
} from '../types/preferences';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { useI18n } from '../i18n/LanguageContext';
import { APP_CREDITS } from '../config/credits';
import { AnimationSettingsPanel } from './AnimationSettingsPanel';
import { SoundSettingsPanel } from './SoundSettingsPanel';
import { getSoundPackMeta } from '../utils/soundConfig';
import { APP_ICONS, AppLogoIcon, filterAppIconsByCollection } from './AppIcons';
import { ChessPiece } from './ChessPieces';

export type SettingsSubPage =
  | 'root'
  | 'app-theme'
  | 'app-icon'
  | 'board-theme'
  | 'piece-style'
  | 'animations'
  | 'sound'
  | 'language'
  | 'gameplay';

interface SettingsSectionProps {
  subPage: SettingsSubPage;
  onChangeSubPage: (page: SettingsSubPage) => void;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
}

const PREVIEW_ROW_PIECES: Array<{ type: 'r' | 'n' | 'b' | 'q' | 'k' | 'p'; color: 'w' | 'b' }> = [
  { type: 'r', color: 'w' },
  { type: 'n', color: 'w' },
  { type: 'b', color: 'w' },
  { type: 'q', color: 'w' },
  { type: 'k', color: 'w' },
  { type: 'p', color: 'w' },
  { type: 'r', color: 'b' },
  { type: 'n', color: 'b' },
  { type: 'b', color: 'b' },
  { type: 'q', color: 'b' },
  { type: 'k', color: 'b' },
  { type: 'p', color: 'b' },
];

const CHESSCOM_THEMES = APP_THEMES.filter((item) => item.isChessCom);
const DARK_THEMES = APP_THEMES.filter((item) => !item.isLight && !item.isChessCom);
const LIGHT_THEMES = APP_THEMES.filter((item) => item.isLight && !item.isChessCom);
const ALL_DARK_THEMES = APP_THEMES.filter((item) => !item.isLight);
const ALL_LIGHT_THEMES = APP_THEMES.filter((item) => item.isLight);
const ALL_BOARDS = [
  ...Object.values(BOARD_THEMES).filter((b) => b.category === 'Chess.com'),
  ...Object.values(BOARD_THEMES).filter((b) => b.category !== 'Chess.com'),
];
const BOARD_CATEGORY_COUNTS: Record<'All' | BoardThemeCategory, number> = {
  All: ALL_BOARDS.length,
  'Chess.com': ALL_BOARDS.filter((b) => b.category === 'Chess.com').length,
  Classic: ALL_BOARDS.filter((b) => b.category === 'Classic').length,
  Wood: ALL_BOARDS.filter((b) => b.category === 'Wood').length,
  Stone: ALL_BOARDS.filter((b) => b.category === 'Stone').length,
  Modern: ALL_BOARDS.filter((b) => b.category === 'Modern').length,
};
const PASTEL_APP_ICONS = filterAppIconsByCollection('pastel');
const MARBLE_APP_ICONS = filterAppIconsByCollection('marble');

const SettingsCreditsFooter: React.FC = React.memo(() => {
  const { t } = useI18n();

  return (
    <footer
      data-testid="settings-credits-footer"
      aria-label={`${t('creditsDevLabel')}: ${APP_CREDITS.developer}`}
      className="mt-auto w-full border-t border-[var(--app-border)] bg-[var(--app-surface)] shrink-0"
    >
      <div className="settings-credits-inner max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 pb-[72px] md:py-3.5">
        <div className="w-full flex flex-col gap-1.5 text-xs">
          <div data-testid="credits-dev" className="flex items-center gap-1.5 text-[var(--app-text-muted)]">
            <span className="font-medium">{t('creditsDevLabel')}:</span>
            <strong className="font-bold text-[var(--app-text)]">{APP_CREDITS.developer}</strong>
          </div>

          {APP_CREDITS.links.map((link) => (
            <div key={link.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
              <span className="font-semibold text-[var(--app-text)] truncate">{t(link.labelKey)}</span>
              <a
                data-testid={link.id === 'discordProfile' ? 'credits-discord-link' : 'credits-discord-server-link'}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t('creditsOpenButton')} ${t(link.labelKey)}`}
                className="inline-flex items-center justify-center gap-1.5 min-w-[78px] px-3 py-1.5 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-accent)] text-[var(--app-text)] hover:text-[var(--app-accent-fg)] border border-[var(--app-border)] hover:border-[var(--app-accent)] text-xs font-semibold transition-colors anim-interactive shrink-0"
              >
                <span>{t('creditsOpenButton')}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
});

SettingsCreditsFooter.displayName = 'SettingsCreditsFooter';

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  subPage,
  onChangeSubPage,
  preferences,
  onUpdatePreferences,
}) => {
  const { t } = useI18n();
  const [themeFilter, setThemeFilter] = useState<'all' | 'chesscom' | 'dark' | 'light'>('all');
  const [boardCategoryFilter, setBoardCategoryFilter] = useState<'All' | BoardThemeCategory>('All');
  const [pieceGroupFilter, setPieceGroupFilter] = useState<'all' | 'design' | 'finish'>('all');

  const activeTheme = APP_THEMES.find((item) => item.id === preferences.appTheme) ?? APP_THEMES[0];
  const activeIcon = APP_ICONS.find((item) => item.id === preferences.appIcon) ?? APP_ICONS[0];
  const activeIconToneLabel =
    activeIcon.tone === 'pastel'
      ? t('iconTonePastel')
      : activeIcon.tone === 'white'
        ? t('iconToneWhite')
        : t('iconToneBlack');
  const activeIconShortBadge =
    activeIcon.tone === 'pastel'
      ? t('iconSetPastelBadge')
      : activeIcon.tone === 'white'
        ? t('white')
        : t('black');
  const activeIconPieceLabel = t(activeIcon.pieceLabelKey);
  const activeBoard = BOARD_THEMES[preferences.boardTheme] ?? BOARD_THEMES.tournament;
  const activePiece = PIECE_STYLES[preferences.pieceStyle] ?? PIECE_STYLES.classic;
  const activeSoundPack = getSoundPackMeta(preferences.soundPack);
  const activeLangOption =
    LANGUAGE_OPTIONS.find((item) => item.id === preferences.language) ?? LANGUAGE_OPTIONS[1];

  const animationPresets: Array<{ id: AnimationLevelId; name: string; desc: string }> = [
    { id: 'off', name: t('animOff'), desc: t('animOffDesc') },
    { id: 'subtle', name: t('animSubtle'), desc: t('animSubtleDesc') },
    { id: 'smooth', name: t('animSmooth'), desc: t('animSmoothDesc') },
    { id: 'expressive', name: t('animExpressive'), desc: t('animExpressiveDesc') },
  ];
  const activeAnimPreset =
    animationPresets.find((p) => p.id === preferences.animationLevel) ?? animationPresets[2];
  const pieceAnimTypeLabels: Record<PieceAnimationTypeId, string> = {
    glide: t('animTypeGlide'),
    arc: t('animTypeArc'),
    snap: t('animTypeSnap'),
    slam: t('animTypeSlam'),
    hop: t('animTypeHop'),
    warp: t('animTypeWarp'),
  };
  const activePieceAnimLabel = pieceAnimTypeLabels[preferences.pieceAnimationType] ?? t('animTypeArc');

  const activeHudCount = [
    preferences.showCoordinates,
    preferences.showLegalMoves,
    preferences.showEvalBar,
    preferences.showMaterialDifference,
  ].filter(Boolean).length;

  const filteredBoards =
    boardCategoryFilter === 'All'
      ? ALL_BOARDS
      : ALL_BOARDS.filter((b) => b.category === boardCategoryFilter);

  const subPageTabs: Array<{ id: Exclude<SettingsSubPage, 'root'>; label: string }> = [
    { id: 'app-theme', label: t('catAppTheme') },
    { id: 'app-icon', label: t('catAppIcon') },
    { id: 'board-theme', label: t('catBoardTheme') },
    { id: 'piece-style', label: t('catPieceStyle') },
    { id: 'animations', label: t('catAnimations') },
    { id: 'sound', label: t('catSound') },
    { id: 'gameplay', label: t('catGameplay') },
    { id: 'language', label: t('catLanguage') },
  ];

  if (subPage === 'root') {
    return (
      <div className="settings-root-shell min-h-screen -mb-20 md:-mb-8 flex flex-col">
        <div
          key="settings-root"
          className="hub-content-pad flex-1 w-full max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8 pb-8 flex flex-col gap-6 anim-view-enter"
          data-testid="settings-view"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--app-text)]">
                {t('settingsTitle')}
              </h1>
              <p className="text-sm text-[var(--app-text-muted)] mt-1">{t('settingsSubtitle')}</p>
            </div>
            <button
              type="button"
              data-testid="settings-reset-defaults"
              onClick={() =>
                onUpdatePreferences({
                  ...DEFAULT_PREFERENCES,
                  language: preferences.language,
                })
              }
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--app-surface)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] hover:border-[var(--app-border-strong)] text-xs font-semibold text-[var(--app-text-muted)] hover:text-[var(--app-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0 anim-interactive"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[var(--app-accent)]" />
              <span>{t('settingsResetDefaults')}</span>
            </button>
          </div>

          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-2.5" data-testid="settings-group-appearance">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)] px-0.5">
                {t('settingsGroupAppearance')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="settings-row-app-theme"
                  onClick={() => onChangeSubPage('app-theme')}
                  style={{ '--stagger': 0 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] flex items-center justify-center shrink-0 anim-icon-float">
                      <Palette className="w-5 h-5 text-[var(--app-accent)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catAppTheme')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                        {t('currentLabel')}:{' '}
                        <span className="font-semibold text-[var(--app-text)]">{activeTheme.name}</span> ·{' '}
                        {APP_THEMES.length} {t('catAppThemeUnit')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="hidden sm:flex items-center gap-1">
                      <span className="w-3.5 h-3.5 rounded border border-black/25" style={{ backgroundColor: activeTheme.swatchBg }} />
                      <span className="w-3.5 h-3.5 rounded border border-black/25" style={{ backgroundColor: activeTheme.swatchSurface }} />
                      <span className="w-3.5 h-3.5 rounded border border-black/20" style={{ backgroundColor: activeTheme.swatchAccent }} />
                    </div>
                    <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors anim-chevron-nudge" />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="settings-row-app-icon"
                  onClick={() => onChangeSubPage('app-icon')}
                  style={{ '--stagger': 1 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AppLogoIcon iconId={preferences.appIcon} className="w-12 h-12 shrink-0 anim-icon-float" />
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catAppIcon')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                        {t('currentLabel')}:{' '}
                        <span className="font-semibold text-[var(--app-text)]">
                          {activeIconPieceLabel} ({activeIconShortBadge})
                        </span>{' '}
                        · {APP_ICONS.length} {t('catAppIconUnit')}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors shrink-0 anim-chevron-nudge" />
                </button>
              </div>
            </section>

            <section className="flex flex-col gap-2.5" data-testid="settings-group-board">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)] px-0.5">
                {t('settingsGroupBoard')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="settings-row-board-theme"
                  onClick={() => onChangeSubPage('board-theme')}
                  style={{ '--stagger': 2 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-12 h-12 rounded-xl overflow-hidden grid grid-cols-2 grid-rows-2 shrink-0 border border-black/25 shadow-sm anim-icon-float">
                      <span style={{ backgroundColor: activeBoard.light }} />
                      <span style={{ backgroundColor: activeBoard.dark }} />
                      <span style={{ backgroundColor: activeBoard.dark }} />
                      <span style={{ backgroundColor: activeBoard.light }} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catBoardTheme')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                        {t('currentLabel')}:{' '}
                        <span className="font-semibold text-[var(--app-text)]">{activeBoard.name}</span> ·{' '}
                        {Object.keys(BOARD_THEMES).length} {t('catBoardThemeUnit')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Grid2x2 className="hidden sm:block w-4 h-4 text-[var(--app-text-subtle)]" />
                    <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors anim-chevron-nudge" />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="settings-row-piece-style"
                  onClick={() => onChangeSubPage('piece-style')}
                  style={{ '--stagger': 3 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] flex items-center justify-center -space-x-2 shrink-0 px-1 anim-icon-float">
                      <div className="w-7 h-7">
                        <ChessPiece type="n" color="w" pieceStyle={preferences.pieceStyle} />
                      </div>
                      <div className="w-7 h-7">
                        <ChessPiece type="k" color="b" pieceStyle={preferences.pieceStyle} />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catPieceStyle')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                        {t('currentLabel')}:{' '}
                        <span className="font-semibold text-[var(--app-text)]">{activePiece.name}</span> ·{' '}
                        {Object.keys(PIECE_STYLES).length} {t('catPieceStyleUnit')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Crown className="hidden sm:block w-4 h-4 text-[var(--app-text-subtle)]" />
                    <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors anim-chevron-nudge" />
                  </div>
                </button>
              </div>
            </section>

            <section className="flex flex-col gap-2.5" data-testid="settings-group-experience">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)] px-0.5">
                {t('settingsGroupExperience')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="settings-row-animations"
                  onClick={() => onChangeSubPage('animations')}
                  style={{ '--stagger': 4 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] flex items-center justify-center shrink-0 anim-icon-float">
                      <Wand2 className="w-5 h-5 text-[var(--app-accent)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catAnimations')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate font-mono tabular-nums">
                        <span className="font-sans font-semibold text-[var(--app-text)]">{activeAnimPreset.name}</span>
                        {preferences.animationLevel !== 'off' && (
                          <>
                            {' '}
                            · <span className="font-sans">{activePieceAnimLabel}</span> · {preferences.pieceSpeedMs}ms
                          </>
                        )}
                        {' · UI: '}
                        <span className="font-sans font-semibold text-[var(--app-accent)]">
                          {(animationPresets.find((p) => p.id === preferences.uiAnimationLevel) ?? activeAnimPreset).name}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Sparkles className="hidden sm:block w-4 h-4 text-[var(--app-text-subtle)]" />
                    <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors anim-chevron-nudge" />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="settings-row-sound"
                  onClick={() => onChangeSubPage('sound')}
                  style={{ '--stagger': 5 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] flex items-center justify-center shrink-0 anim-icon-float">
                      {preferences.muted ? (
                        <VolumeX className="w-5 h-5 text-[var(--app-text-muted)]" />
                      ) : (
                        <Volume2 className="w-5 h-5 text-[var(--app-accent)]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catSound')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                        {preferences.muted ? (
                          t('audioMuted')
                        ) : (
                          <>
                            <span className="font-semibold text-[var(--app-text)]">{activeSoundPack.name}</span> ·{' '}
                            <span className="font-mono tabular-nums">{preferences.soundVolume}%</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--app-surface-2)] border border-[var(--app-border)] text-xs font-bold text-[var(--app-accent)]">
                      {preferences.muted ? 'OFF' : activeSoundPack.badge}
                    </span>
                    <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors anim-chevron-nudge" />
                  </div>
                </button>
              </div>
            </section>

            <section className="flex flex-col gap-2.5" data-testid="settings-group-system">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)] px-0.5">
                {t('settingsGroupSystem')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="settings-row-gameplay"
                  onClick={() => onChangeSubPage('gameplay')}
                  style={{ '--stagger': 6 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] flex items-center justify-center shrink-0 anim-icon-float">
                      <SlidersHorizontal className="w-5 h-5 text-[var(--app-accent)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catGameplay')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 font-mono tabular-nums truncate">
                        {t('depthLabel')} {preferences.analysisDepth} · {preferences.multiPv} {t('pvLinesUnit')} ·{' '}
                        {activeHudCount}/4 {t('hudActiveUnit')}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors shrink-0 anim-chevron-nudge" />
                </button>

                <button
                  type="button"
                  data-testid="settings-row-language"
                  onClick={() => onChangeSubPage('language')}
                  style={{ '--stagger': 7 } as React.CSSProperties}
                  className="w-full p-4 sm:p-5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-hover)] transition-all flex items-center justify-between gap-4 text-left cursor-pointer group anim-card-stagger anim-interactive"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] flex items-center justify-center shrink-0 anim-icon-float">
                      <Globe className="w-5 h-5 text-[var(--app-accent)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--app-text)] truncate">{t('catLanguage')}</div>
                      <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                        <span className="font-semibold text-[var(--app-text)]">
                          {activeLangOption.nativeName}
                        </span>{' '}
                        · VN / EN / TW / JP
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--app-surface-2)] border border-[var(--app-border)] text-xs font-mono font-bold text-[var(--app-accent)]">
                      {activeLangOption.code}
                    </span>
                    <ChevronRight className="w-5 h-5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] transition-colors anim-chevron-nudge" />
                  </div>
                </button>
              </div>
            </section>
          </div>
        </div>
        <SettingsCreditsFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen -mb-4 md:-mb-8 flex flex-col">
      <div
        key={`settings-subpage-${subPage}`}
        className="hub-content-pad flex-1 w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8 pb-8 flex flex-col gap-6 anim-view-enter"
        data-testid={`settings-subpage-${subPage}`}
      >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeSubPage('root')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--app-accent)] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('backToSettings')}</span>
          </button>

          <nav
            aria-label={t('settingsTitle')}
            data-testid="settings-subpage-nav"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)]"
          >
            {subPageTabs.map((tab) => {
              const active = subPage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`settings-tab-${tab.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onChangeSubPage(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 anim-interactive ${
                    active
                      ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--app-text)]">
              {subPage === 'app-theme' && t('catAppTheme')}
              {subPage === 'app-icon' && t('catAppIcon')}
              {subPage === 'board-theme' && t('catBoardTheme')}
              {subPage === 'piece-style' && t('catPieceStyle')}
              {subPage === 'animations' && t('catAnimations')}
              {subPage === 'sound' && t('catSound')}
              {subPage === 'language' && t('catLanguage')}
              {subPage === 'gameplay' && t('catGameplay')}
            </h1>
            <p className="text-sm text-[var(--app-text-muted)] mt-1">
              {subPage === 'app-theme' && t('catAppThemeSub', { count: APP_THEMES.length })}
              {subPage === 'app-icon' && t('catAppIconSub')}
              {subPage === 'board-theme' && t('catBoardThemeSub', { count: ALL_BOARDS.length })}
              {subPage === 'piece-style' && t('catPieceStyleSub')}
              {subPage === 'animations' && t('catAnimationsSub')}
              {subPage === 'sound' && t('catSoundSub')}
              {subPage === 'language' && t('catLanguageSub')}
              {subPage === 'gameplay' && t('catGameplaySub')}
            </p>
          </div>
        </div>
      </div>

      {subPage === 'app-theme' && (
        <div className="flex flex-col gap-5">
          <div
            role="group"
            aria-label="Filter app themes"
            className="self-start inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)]"
          >
            {(
              [
                { id: 'all', label: `${t('filterAll')} (${APP_THEMES.length})` },
                { id: 'chesscom', label: `Chess.com (${CHESSCOM_THEMES.length})` },
                { id: 'dark', label: `${t('filterDark')} (${ALL_DARK_THEMES.length})` },
                { id: 'light', label: `${t('filterLight')} (${ALL_LIGHT_THEMES.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={themeFilter === opt.id}
                onClick={() => setThemeFilter(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap anim-interactive ${
                  themeFilter === opt.id
                    ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)]'
                    : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div key={themeFilter} className="flex flex-col gap-5 anim-panel-fade">
          {(themeFilter === 'all' || themeFilter === 'chesscom') && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('chessComThemesHeading')} ({CHESSCOM_THEMES.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {CHESSCOM_THEMES.map((item) => {
                  const active = preferences.appTheme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ appTheme: item.id })}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-3 anim-interactive ${
                        active
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                          : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchBg }} />
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchSurface }} />
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchAccent }} />
                        </div>
                        {active && <Check className="w-4 h-4 text-[var(--app-accent)]" />}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--app-text)]">{item.name}</div>
                        <div className="text-xs text-[var(--app-text-muted)] mt-0.5 leading-snug">{item.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {(themeFilter === 'all' || themeFilter === 'dark') && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('darkThemesHeading')} ({themeFilter === 'dark' ? ALL_DARK_THEMES.length : DARK_THEMES.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(themeFilter === 'dark' ? ALL_DARK_THEMES : DARK_THEMES).map((item) => {
                  const active = preferences.appTheme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ appTheme: item.id })}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-3 anim-interactive ${
                        active
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                          : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-6 h-6 rounded-md border border-white/15" style={{ backgroundColor: item.swatchBg }} />
                          <span className="w-6 h-6 rounded-md border border-white/15" style={{ backgroundColor: item.swatchSurface }} />
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchAccent }} />
                        </div>
                        {active && <Check className="w-4 h-4 text-[var(--app-accent)]" />}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--app-text)]">{item.name}</div>
                        <div className="text-xs text-[var(--app-text-muted)] mt-0.5 leading-snug">{item.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {(themeFilter === 'all' || themeFilter === 'light') && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('lightThemesHeading')} ({themeFilter === 'light' ? ALL_LIGHT_THEMES.length : LIGHT_THEMES.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(themeFilter === 'light' ? ALL_LIGHT_THEMES : LIGHT_THEMES).map((item) => {
                  const active = preferences.appTheme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ appTheme: item.id })}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-3 anim-interactive ${
                        active
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                          : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchBg }} />
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchSurface }} />
                          <span className="w-6 h-6 rounded-md border border-black/20" style={{ backgroundColor: item.swatchAccent }} />
                        </div>
                        {active && <Check className="w-4 h-4 text-[var(--app-accent)]" />}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[var(--app-text)]">{item.name}</div>
                        <div className="text-xs text-[var(--app-text-muted)] mt-0.5 leading-snug">{item.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          </div>
        </div>
      )}

      {subPage === 'app-icon' && (
        <div className="flex flex-col gap-5">
          <div className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <AppLogoIcon iconId={preferences.appIcon} className="w-16 h-16 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--app-accent)]">{t('activeAppEmblem')}</div>
                <div
                  data-testid="active-app-icon-title"
                  className="text-lg font-extrabold text-[var(--app-text)] leading-tight mt-0.5 truncate"
                >
                  {activeIconPieceLabel} · {activeIconShortBadge}
                </div>
                <div className="text-xs text-[var(--app-text-muted)] mt-0.5">{activeIconToneLabel}</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div
                aria-hidden="true"
                className="w-14 h-14 rounded-xl flex items-center justify-center border border-white/10"
                style={{
                  background: 'radial-gradient(circle at 30% 25%, #2B2F3B 0%, #14171F 100%)',
                }}
              >
                <AppLogoIcon iconId={preferences.appIcon} className="w-10 h-10" />
              </div>
              <div
                aria-hidden="true"
                className="w-14 h-14 rounded-xl flex items-center justify-center border border-black/10"
                style={{
                  background: 'radial-gradient(circle at 30% 25%, #F6F7FA 0%, #D3D7E2 100%)',
                }}
              >
                <AppLogoIcon iconId={preferences.appIcon} className="w-10 h-10" />
              </div>
            </div>
          </div>

          <section className="flex flex-col gap-3" data-testid="icon-set-pastel">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('iconSetPastelHeading')} ({PASTEL_APP_ICONS.length})
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {PASTEL_APP_ICONS.map((ic) => {
                const active = preferences.appIcon === ic.id;
                const pieceTitle = t(ic.pieceLabelKey);
                return (
                  <button
                    key={ic.id}
                    type="button"
                    data-testid={`app-icon-${ic.id}`}
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ appIcon: ic.id })}
                    className={`p-3.5 rounded-xl border flex flex-col items-center gap-2.5 transition-all cursor-pointer relative anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-2 right-2 text-[var(--app-accent)]">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <div
                      className="w-full py-3 rounded-lg flex items-center justify-center border border-[#9EB0F0]/25"
                      style={{
                        background:
                          'radial-gradient(circle at 32% 24%, rgba(212,222,255,0.34) 0%, rgba(135,156,235,0.2) 56%, rgba(76,94,168,0.16) 100%)',
                      }}
                    >
                      <AppLogoIcon iconId={ic.id} className="w-16 h-16" />
                    </div>
                    <div className="text-center min-w-0 w-full">
                      <div className="text-xs font-bold text-[var(--app-text)] leading-tight truncate">
                        {pieceTitle}
                      </div>
                      <div className="text-[10px] text-[var(--app-text-muted)] mt-0.5 truncate">
                        {t('iconSetPastelBadge')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="flex flex-col gap-3" data-testid="icon-set-unified">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('iconSetUnifiedHeading')} ({MARBLE_APP_ICONS.length})
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {MARBLE_APP_ICONS.map((ic) => {
                const active = preferences.appIcon === ic.id;
                const pieceTitle = t(ic.pieceLabelKey);
                const isWhiteTone = ic.tone === 'white';
                return (
                  <button
                    key={ic.id}
                    type="button"
                    data-testid={`app-icon-${ic.id}`}
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ appIcon: ic.id })}
                    className={`p-3.5 rounded-xl border flex flex-col items-center gap-2.5 transition-all cursor-pointer relative anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-2 right-2 text-[var(--app-accent)]">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <div
                      className={`w-full py-3 rounded-lg flex items-center justify-center border ${
                        isWhiteTone ? 'border-white/10' : 'border-white/15'
                      }`}
                      style={{
                        background: isWhiteTone
                          ? 'radial-gradient(circle at 32% 24%, rgba(226,230,242,0.18) 0%, rgba(34,38,48,0.84) 56%, rgba(16,19,26,0.94) 100%)'
                          : 'radial-gradient(circle at 32% 24%, rgba(240,243,250,0.44) 0%, rgba(176,182,196,0.24) 56%, rgba(110,116,132,0.16) 100%)',
                      }}
                    >
                      <AppLogoIcon iconId={ic.id} className="w-16 h-16" />
                    </div>
                    <div className="text-center min-w-0 w-full">
                      <div className="text-xs font-bold text-[var(--app-text)] leading-tight truncate">
                        {pieceTitle}
                      </div>
                      <div className="text-[10px] text-[var(--app-text-muted)] mt-0.5 truncate">
                        {isWhiteTone ? t('white') : t('black')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {subPage === 'board-theme' && (
        <div className="flex flex-col gap-5">
          <div className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--app-text)]">
                {t('livePreview')} · {activeBoard.name}
              </span>
              <span className="text-[var(--app-text-muted)]">
                {t('piecesLabel')}: {activePiece.name}
              </span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-12 rounded-lg overflow-hidden border border-black/25">
              {PREVIEW_ROW_PIECES.map((item, idx) => {
                const isLight = idx % 2 === 0;
                const isLastMove = idx === 3 || idx === 4;
                const bg = isLastMove
                  ? isLight
                    ? activeBoard.lastMoveLight
                    : activeBoard.lastMoveDark
                  : isLight
                    ? activeBoard.light
                    : activeBoard.dark;
                return (
                  <div
                    key={`${item.color}-${item.type}-${idx}`}
                    className="aspect-square flex items-center justify-center p-1"
                    style={{ backgroundColor: bg }}
                  >
                    <ChessPiece type={item.type} color={item.color} pieceStyle={preferences.pieceStyle} />
                  </div>
                );
              })}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter board themes by material"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] self-start"
          >
            {(['All', 'Chess.com', 'Classic', 'Wood', 'Stone', 'Modern'] as const).map((cat) => {
              const count = BOARD_CATEGORY_COUNTS[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={boardCategoryFilter === cat}
                  onClick={() => setBoardCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap anim-interactive ${
                    boardCategoryFilter === cat
                      ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {cat === 'All' ? t('filterAll') : cat} ({count})
                </button>
              );
            })}
          </div>

          <div key={boardCategoryFilter} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 anim-panel-fade">
            {filteredBoards.map((b) => {
              const active = preferences.boardTheme === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ boardTheme: b.id as BoardThemeId })}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-2.5 anim-interactive ${
                    active
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                  }`}
                >
                  <div className="w-full aspect-[2/1] rounded-lg overflow-hidden grid grid-cols-4 grid-rows-2 border border-black/25">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((cell) => {
                      const row = Math.floor(cell / 4);
                      const col = cell % 4;
                      const light = (row + col) % 2 === 0;
                      const isHighlight = cell === 2 || cell === 5;
                      const bg = isHighlight
                        ? light
                          ? b.lastMoveLight
                          : b.lastMoveDark
                        : light
                          ? b.light
                          : b.dark;
                      return <span key={cell} style={{ backgroundColor: bg }} />;
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-[var(--app-text)] truncate">{b.name}</span>
                      <span className="block text-[10px] text-[var(--app-text-subtle)]">{b.category}</span>
                    </div>
                    {active && <Check className="w-4 h-4 text-[var(--app-accent)] shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {subPage === 'piece-style' && (
        <div className="flex flex-col gap-5">
          <div className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--app-text)]">
                {t('livePreview')} · {activePiece.name}
              </span>
              <span className="text-[var(--app-text-muted)]">
                {t('boardLabel')}: {activeBoard.name}
              </span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-12 rounded-lg overflow-hidden border border-black/25">
              {PREVIEW_ROW_PIECES.map((item, idx) => {
                const isLight = idx % 2 === 0;
                return (
                  <div
                    key={`${item.color}-${item.type}-${idx}`}
                    className="aspect-square flex items-center justify-center p-1"
                    style={{ backgroundColor: isLight ? activeBoard.light : activeBoard.dark }}
                  >
                    <ChessPiece type={item.type} color={item.color} pieceStyle={preferences.pieceStyle} />
                  </div>
                );
              })}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter piece styles"
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] self-start"
          >
            {(
              [
                { id: 'all', label: t('filterAll') },
                { id: 'design', label: 'Sculpted Styles' },
                { id: 'finish', label: 'Color Finishes' },
              ] as const
            ).map((tab) => {
              const allIds = Object.keys(PIECE_STYLES) as PieceStyleId[];
              const count =
                tab.id === 'all'
                  ? allIds.length
                  : allIds.filter((id) => PIECE_STYLES[id].styleGroup === tab.id).length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`piece-filter-${tab.id}`}
                  aria-pressed={pieceGroupFilter === tab.id}
                  onClick={() => setPieceGroupFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap anim-interactive ${
                    pieceGroupFilter === tab.id
                      ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)]'
                      : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>

          <div key={pieceGroupFilter} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 anim-panel-fade">
            {(Object.keys(PIECE_STYLES) as PieceStyleId[])
              .filter((pid) => pieceGroupFilter === 'all' || PIECE_STYLES[pid].styleGroup === pieceGroupFilter)
              .map((pid) => {
              const style = PIECE_STYLES[pid];
              const active = preferences.pieceStyle === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  data-testid={`piece-style-card-${pid}`}
                  onClick={() => onUpdatePreferences({ pieceStyle: pid })}
                  className={`p-3.5 rounded-xl border flex flex-col items-center gap-2.5 transition-all cursor-pointer anim-interactive ${
                    active
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                      : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                  }`}
                >
                  <div
                    className="w-full py-2.5 px-1.5 rounded-lg flex items-center justify-center gap-1 border border-black/20"
                    style={{
                      background: `linear-gradient(90deg, ${activeBoard.light} 50%, ${activeBoard.dark} 50%)`,
                    }}
                  >
                    <div className="w-9 h-9">
                      <ChessPiece type="k" color="w" pieceStyle={pid} />
                    </div>
                    <div className="w-9 h-9">
                      <ChessPiece type="n" color="b" pieceStyle={pid} />
                    </div>
                    <div className="w-9 h-9">
                      <ChessPiece type="r" color="w" pieceStyle={pid} />
                    </div>
                  </div>
                  <div className="w-full flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[var(--app-text)] truncate">{style.name}</span>
                    {active && <Check className="w-4 h-4 text-[var(--app-accent)] shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {subPage === 'animations' && (
        <AnimationSettingsPanel
          preferences={preferences}
          activeBoard={activeBoard}
          onUpdatePreferences={onUpdatePreferences}
        />
      )}

      {subPage === 'language' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" data-testid="language-selector-grid">
          {LANGUAGE_OPTIONS.map((option, idx) => {
            const active = preferences.language === option.id;
            return (
              <button
                key={option.id}
                type="button"
                data-testid={`lang-option-${option.code.toLowerCase()}`}
                aria-pressed={active}
                onClick={() => onUpdatePreferences({ language: option.id })}
                style={{ '--stagger': idx } as React.CSSProperties}
                className={`p-5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-4 anim-card-stagger anim-interactive ${
                  active
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                    : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-xl border flex items-center justify-center font-mono font-extrabold text-sm shrink-0 ${
                      active
                        ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)] border-[var(--app-accent)]'
                        : 'bg-[var(--app-surface-2)] text-[var(--app-text)] border-[var(--app-border)]'
                    }`}
                  >
                    {option.code}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-extrabold text-[var(--app-text)] leading-tight truncate">
                      {option.nativeName}
                    </div>
                    <div className="text-xs text-[var(--app-text-muted)] mt-0.5 truncate">
                      {option.englishName} · {option.regionLabel}
                    </div>
                  </div>
                </div>
                {active && <Check className="w-5 h-5 text-[var(--app-accent)] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {subPage === 'sound' && (
        <SoundSettingsPanel preferences={preferences} onUpdatePreferences={onUpdatePreferences} />
      )}

      {subPage === 'gameplay' && (
        <div className="flex flex-col gap-5">
          <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-3.5">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('gameplayHudHeading')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  id: 'coords',
                  label: t('toggleCoords'),
                  checked: preferences.showCoordinates,
                  toggle: () => onUpdatePreferences({ showCoordinates: !preferences.showCoordinates }),
                },
                {
                  id: 'legal-moves',
                  label: t('toggleLegalMoves'),
                  checked: preferences.showLegalMoves,
                  toggle: () => onUpdatePreferences({ showLegalMoves: !preferences.showLegalMoves }),
                },
                {
                  id: 'eval-bar',
                  label: t('toggleEvalBar'),
                  checked: preferences.showEvalBar,
                  toggle: () => onUpdatePreferences({ showEvalBar: !preferences.showEvalBar }),
                },
                {
                  id: 'material-diff',
                  label: t('toggleMaterialDiff'),
                  checked: preferences.showMaterialDifference,
                  toggle: () =>
                    onUpdatePreferences({ showMaterialDifference: !preferences.showMaterialDifference }),
                },
                {
                  id: 'sounds',
                  label: t('toggleSounds'),
                  checked: !preferences.muted,
                  toggle: () => onUpdatePreferences({ muted: !preferences.muted }),
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="switch"
                  data-testid={`toggle-${opt.id}`}
                  aria-checked={opt.checked}
                  onClick={opt.toggle}
                  className="flex items-center justify-between px-4 py-3.5 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] hover:border-[var(--app-border-strong)] transition-colors cursor-pointer anim-interactive"
                >
                  <span className="text-xs font-semibold text-[var(--app-text)]">{opt.label}</span>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      opt.checked ? 'bg-[var(--app-accent)]' : 'bg-black/30'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        opt.checked ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-5 flex flex-col gap-4">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('gameplayEngineHeading')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="pref-depth-slider" className="text-xs font-bold text-[var(--app-text)]">
                    {t('defaultDepth')}
                  </label>
                  <span className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]">
                    {t('depthLabel')} {preferences.analysisDepth}
                  </span>
                </div>
                <input
                  id="pref-depth-slider"
                  type="range"
                  min={8}
                  max={22}
                  step={1}
                  value={preferences.analysisDepth}
                  onChange={(e) => onUpdatePreferences({ analysisDepth: Number(e.target.value) })}
                  className="w-full accent-[var(--app-accent)] cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--app-text-muted)] mt-1">
                  <span>8</span>
                  <span>16</span>
                  <span>22</span>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--app-text)]">{t('multiPvLines')}</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => onUpdatePreferences({ multiPv: n })}
                      className={`w-8 h-8 rounded-lg font-mono text-xs font-bold cursor-pointer anim-interactive ${
                        preferences.multiPv === n
                          ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)]'
                          : 'bg-[var(--app-surface-2)] text-[var(--app-text-muted)] border border-[var(--app-border)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
      </div>
    </div>
  );
};
