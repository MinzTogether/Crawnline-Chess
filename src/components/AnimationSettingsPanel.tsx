import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Crown,
  Layers,
  LayoutGrid,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Wand2,
} from 'lucide-react';
import type { BoardTheme } from '../types/chess';
import type {
  AnimationEasingId,
  AnimationLevelId,
  AppPreferences,
  CaptureEffectId,
  PieceAnimationTypeId,
  UiTransitionStyleId,
} from '../types/preferences';
import {
  IMPACT_INTENSITY_MAX,
  IMPACT_INTENSITY_MIN,
  PIECE_ARC_HEIGHT_MAX,
  PIECE_ARC_HEIGHT_MIN,
  PIECE_SPEED_MAX_MS,
  PIECE_SPEED_MIN_MS,
  UI_MICRO_LIFT_MAX_PX,
  UI_MICRO_LIFT_MIN_PX,
  UI_SPEED_MAX,
  UI_SPEED_MIN,
  UI_STAGGER_MAX_MS,
  UI_STAGGER_MIN_MS,
  getAnimationPresetPatch,
  getUiAnimationPresetPatch,
} from '../utils/animationConfig';
import { useI18n } from '../i18n/LanguageContext';
import { ChessPiece } from './ChessPieces';
import { MoveBadge } from './MoveBadge';

interface AnimationSettingsPanelProps {
  preferences: AppPreferences;
  activeBoard: BoardTheme;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
}

const PREVIEW_SHARDS = [
  { x: '-22px', y: '-18px', rot: '-42deg' },
  { x: '22px', y: '-18px', rot: '42deg' },
  { x: '-26px', y: '6px', rot: '-75deg' },
  { x: '26px', y: '6px', rot: '75deg' },
  { x: '-14px', y: '22px', rot: '-120deg' },
  { x: '14px', y: '22px', rot: '120deg' },
] as const;

const PREVIEW_CHECKMATE_SPARKS = [
  { x: '0px', y: '-28px', rot: '0deg', gold: true },
  { x: '24px', y: '-18px', rot: '45deg', gold: false },
  { x: '28px', y: '8px', rot: '95deg', gold: true },
  { x: '0px', y: '28px', rot: '180deg', gold: false },
  { x: '-28px', y: '8px', rot: '-95deg', gold: true },
  { x: '-24px', y: '-18px', rot: '-45deg', gold: false },
] as const;

export const AnimationSettingsPanel: React.FC<AnimationSettingsPanelProps> = ({
  preferences,
  activeBoard,
  onUpdatePreferences,
}) => {
  const { t } = useI18n();
  const [activeDomain, setActiveDomain] = useState<'board' | 'ui'>('board');
  const [previewStep, setPreviewStep] = useState<number>(0);
  const [previewMode, setPreviewMode] = useState<'move' | 'capture' | 'checkmate'>('move');
  const [previewCheckActive, setPreviewCheckActive] = useState<boolean>(false);

  const [uiPreviewPageIdx, setUiPreviewPageIdx] = useState<number>(0);
  const [uiPreviewStaggerKey, setUiPreviewStaggerKey] = useState<number>(0);
  const [uiPreviewModalOpen, setUiPreviewModalOpen] = useState<boolean>(false);

  const isOff = preferences.animationLevel === 'off';
  const isUiOff = preferences.uiAnimationLevel === 'off' || !preferences.uiTransitions;

  const triggerPreview = (mode: 'move' | 'capture' | 'checkmate' = 'move') => {
    setPreviewMode(mode);
    setPreviewStep((s) => s + 1);
  };

  const triggerUiPagePreview = () => {
    setUiPreviewPageIdx((prev) => (prev + 1) % 3);
    setUiPreviewStaggerKey((k) => k + 1);
  };

  const animationPresets: Array<{ id: AnimationLevelId; name: string; desc: string }> = [
    { id: 'off', name: t('animOff'), desc: t('animOffDesc') },
    { id: 'subtle', name: t('animSubtle'), desc: t('animSubtleDesc') },
    { id: 'smooth', name: t('animSmooth'), desc: t('animSmoothDesc') },
    { id: 'expressive', name: t('animExpressive'), desc: t('animExpressiveDesc') },
  ];

  const uiTransitionStyles: Array<{
    id: UiTransitionStyleId;
    name: string;
    desc: string;
    svg: React.ReactNode;
  }> = [
    {
      id: 'slide',
      name: t('uiStyleSlide'),
      desc: t('uiStyleSlideDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-6 h-5 shrink-0" fill="none" aria-hidden="true">
          <rect x="4" y="6" width="20" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
          <path d="M14 14 L14 8 M11.5 10.5 L14 8 L16.5 10.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'scale',
      name: t('uiStyleScale'),
      desc: t('uiStyleScaleDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-6 h-5 shrink-0" fill="none" aria-hidden="true">
          <rect x="7" y="5" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2 2" opacity="0.6" />
          <rect x="4" y="3" width="20" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
        </svg>
      ),
    },
    {
      id: 'fade',
      name: t('uiStyleFade'),
      desc: t('uiStyleFadeDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-6 h-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="11" cy="10" r="5" stroke="currentColor" strokeWidth="1.8" opacity="0.5" />
          <circle cx="17" cy="10" r="5" stroke="currentColor" strokeWidth="1.9" />
        </svg>
      ),
    },
    {
      id: 'pop',
      name: t('uiStylePop'),
      desc: t('uiStylePopDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-6 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M14 3 L16.2 7.6 L21.2 8.3 L17.5 11.8 L18.4 16.8 L14 14.4 L9.6 16.8 L10.5 11.8 L6.8 8.3 L11.8 7.6 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  const pieceAnimTypes: Array<{
    id: PieceAnimationTypeId;
    name: string;
    desc: string;
    svg: React.ReactNode;
  }> = [
    {
      id: 'glide',
      name: t('animTypeGlide'),
      desc: t('animTypeGlideDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 13 L23 13" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M19 9 L24 13 L19 17" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'arc',
      name: t('animTypeArc'),
      desc: t('animTypeArcDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 15 Q14 2 24 15" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="24" cy="15" r="2.2" fill="currentColor" />
        </svg>
      ),
    },
    {
      id: 'snap',
      name: t('animTypeSnap'),
      desc: t('animTypeSnapDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 10 L18 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 2.5" />
          <circle cx="22" cy="10" r="3.2" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="22" cy="10" r="1.2" fill="currentColor" />
        </svg>
      ),
    },
    {
      id: 'slam',
      name: t('animTypeSlam'),
      desc: t('animTypeSlamDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M4 13 C8 4 17 4 21 14" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M16 17 L26 17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M18 14 L15 12 M24 14 L26.5 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'hop',
      name: t('animTypeHop'),
      desc: t('animTypeHopDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 15 Q11 2 18 15 Q21.5 9.5 25 15" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'warp',
      name: t('animTypeWarp'),
      desc: t('animTypeWarpDesc'),
      svg: (
        <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="6" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.8" opacity="0.45" />
          <path d="M10.5 10 L17.5 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 3" />
          <path d="M22 5.5 L23.2 8.8 L26.5 10 L23.2 11.2 L22 14.5 L20.8 11.2 L17.5 10 L20.8 8.8 Z" fill="currentColor" />
        </svg>
      ),
    },
  ];

  const captureEffects: Array<{
    id: CaptureEffectId;
    name: string;
    desc: string;
    svg: React.ReactNode;
  }> = [
    {
      id: 'ring',
      name: t('animCaptureRing'),
      desc: t('animCaptureRingDesc'),
      svg: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2.5" opacity="0.7" />
        </svg>
      ),
    },
    {
      id: 'shatter',
      name: t('animCaptureShatter'),
      desc: t('animCaptureShatterDesc'),
      svg: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M12 3 L12 7 M12 17 L12 21 M3 12 L7 12 M17 12 L21 12 M5.6 5.6 L8.4 8.4 M15.6 15.6 L18.4 18.4 M18.4 5.6 L15.6 8.4 M8.4 15.6 L5.6 18.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: 'knockback',
      name: t('animCaptureKnockback'),
      desc: t('animCaptureKnockbackDesc'),
      svg: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M4 17 L18 6" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M12.5 5.5 L18.5 5.5 L18.5 11.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'vaporize',
      name: t('animCaptureVaporize'),
      desc: t('animCaptureVaporizeDesc'),
      svg: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" aria-hidden="true">
          <path d="M8 18 C8 14 10 14 10 10 C10 7.5 9 6 9 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M14 18 C14 13.5 16 13.5 16 9.5 C16 7 15 5.5 15 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </svg>
      ),
    },
    {
      id: 'none',
      name: t('animCaptureNone'),
      desc: t('animCaptureNoneDesc'),
      svg: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.9" opacity="0.65" />
          <path d="M6.8 17.2 L17.2 6.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const easingOptions: Array<{ id: AnimationEasingId; label: string; svgPath: string }> = [
    { id: 'linear', label: t('animEaseLinear'), svgPath: 'M3 17 L21 3' },
    { id: 'ease-out', label: t('animEaseOut'), svgPath: 'M3 17 C6 6 12 3 21 3' },
    { id: 'smooth', label: t('animEaseSmooth'), svgPath: 'M3 17 C8 16 10 3 21 3' },
    { id: 'snappy', label: t('animEaseSnappy'), svgPath: 'M3 17 C5 3.5 9 3 21 3' },
    { id: 'spring', label: t('animEaseSpring'), svgPath: 'M3 17 C8 14 11 0.5 16 4.5 C18.5 6 19.8 3 21 3' },
    { id: 'cinematic', label: t('animEaseCinematic'), svgPath: 'M3 17 C11 17 13 3 21 3' },
  ];

  const activeAnimPreset =
    animationPresets.find((p) => p.id === preferences.animationLevel) ?? animationPresets[2];
  const activeUiPreset =
    animationPresets.find((p) => p.id === preferences.uiAnimationLevel) ?? animationPresets[2];
  const activeUiStyle =
    uiTransitionStyles.find((s) => s.id === preferences.uiTransitionStyle) ?? uiTransitionStyles[0];
  const activePieceAnim =
    pieceAnimTypes.find((item) => item.id === preferences.pieceAnimationType) ?? pieceAnimTypes[1];

  const isCheckmatePreview = previewMode === 'checkmate' && previewStep > 0;
  const previewAtDest = isCheckmatePreview ? true : previewStep % 2 === 1;
  const knightOriginCol = previewAtDest ? 0 : 2;
  const knightOriginRow = previewAtDest ? 1 : 0;
  const knightDestCol = previewAtDest ? 2 : 0;
  const knightDestRow = previewAtDest ? 0 : 1;
  const previewScaleFactor = 100 / 84;
  const knightSlideX = `${(knightOriginCol - knightDestCol) * 100 * previewScaleFactor}%`;
  const knightSlideY = `${(knightOriginRow - knightDestRow) * 100 * previewScaleFactor}%`;
  const knightTiltSign = knightDestCol >= knightOriginCol ? 1 : -1;
  const knockX = knightDestCol >= knightOriginCol ? '82%' : '-82%';
  const knockY = knightDestRow <= knightOriginRow ? '-58%' : '42%';
  const knockRot = knightDestCol >= knightOriginCol ? '34deg' : '-34deg';
  const previewEvalScale = isCheckmatePreview
    ? 1
    : previewMode === 'capture' && previewStep > 0
      ? 0.84
      : previewAtDest
        ? 0.72
        : 0.46;

  const trailX1 = knightOriginCol * 100 + 50;
  const trailY1 = knightOriginRow * 100 + 50;
  const trailX2 = knightDestCol * 100 + 50;
  const trailY2 = knightDestRow * 100 + 50;

  const uiPreviewPages = [
    {
      title: t('navHome'),
      badge: 'Stockfish 16 · 3100',
      cards: [
        { label: t('modeStockfishTitle'), meta: '800 — 3100 Elo' },
        { label: t('modeAnalysisTitle'), meta: 'MultiPV · Game Review' },
        { label: t('modeChess960Title'), meta: '960 Positions' },
      ],
    },
    {
      title: t('navProfile'),
      badge: '94.2% Accuracy',
      cards: [
        { label: 'Italian Game · C50', meta: '1-0 · 95.4% Acc' },
        { label: 'Sicilian Defense · B90', meta: '1-0 · 92.8% Acc' },
        { label: 'Queen’s Gambit · D37', meta: '½-½ · 94.1% Acc' },
      ],
    },
    {
      title: t('navSettings'),
      badge: activeUiStyle.name,
      cards: [
        { label: t('catAppTheme'), meta: '36 Themes' },
        { label: t('catBoardTheme'), meta: '34 Boards' },
        { label: t('catAnimations'), meta: `${preferences.uiSpeedMultiplier.toFixed(2)}× · ${preferences.uiStaggerDelayMs}ms` },
      ],
    },
  ];
  const currentUiPreviewPage = uiPreviewPages[uiPreviewPageIdx] ?? uiPreviewPages[0];

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label={t('catAnimations')}
        className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-[var(--app-surface)] border border-[var(--app-border)]"
      >
        <button
          type="button"
          role="tab"
          data-testid="anim-domain-board"
          aria-selected={activeDomain === 'board'}
          onClick={() => setActiveDomain('board')}
          className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer anim-interactive ${
            activeDomain === 'board'
              ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)] shadow-xs'
              : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-2)]'
          }`}
        >
          <Wand2 className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('animTabBoard')}</span>
          <span
            className={`hidden sm:inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
              activeDomain === 'board'
                ? 'bg-black/20 text-[var(--app-accent-fg)]'
                : 'bg-[var(--app-surface-2)] text-[var(--app-accent)]'
            }`}
          >
            {activeAnimPreset.name}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="anim-domain-ui"
          aria-selected={activeDomain === 'ui'}
          onClick={() => setActiveDomain('ui')}
          className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-extrabold transition-all cursor-pointer anim-interactive ${
            activeDomain === 'ui'
              ? 'bg-[var(--app-accent)] text-[var(--app-accent-fg)] shadow-xs'
              : 'text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:bg-[var(--app-surface-2)]'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('animTabUi')}</span>
          <span
            className={`hidden sm:inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
              activeDomain === 'ui'
                ? 'bg-black/20 text-[var(--app-accent-fg)]'
                : 'bg-[var(--app-surface-2)] text-[var(--app-accent)]'
            }`}
          >
            {activeUiPreset.name}
          </span>
        </button>
      </div>

      {activeDomain === 'board' ? (
        <div key="anim-domain-board-panel" className="flex flex-col gap-5 anim-panel-fade">
          <div className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col gap-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-extrabold text-[var(--app-text)]">{t('animPreviewTitle')}</span>
                <span className="text-[11px] font-mono tabular-nums text-[var(--app-accent)] font-bold">
                  {isOff
                    ? '0ms'
                    : `${activePieceAnim.name} · ${preferences.pieceSpeedMs}ms · ${preferences.uiSpeedMultiplier.toFixed(2)}×`}
                </span>
              </div>
              <p className="text-xs text-[var(--app-text-muted)] max-w-[400px] leading-relaxed">
                {activeAnimPreset.name} · {activeAnimPreset.desc}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="replay-animation-preview"
                  onClick={() => triggerPreview('move')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold cursor-pointer anim-interactive whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t('animPreviewReplay')}</span>
                </button>
                <button
                  type="button"
                  data-testid="replay-capture-preview"
                  onClick={() => triggerPreview('capture')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] hover:border-[var(--app-accent)] text-[var(--app-text)] text-xs font-bold cursor-pointer anim-interactive whitespace-nowrap"
                >
                  <Swords className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>{t('animPreviewCapture')}</span>
                </button>
                <button
                  type="button"
                  data-testid="replay-checkmate-preview"
                  onClick={() => triggerPreview('checkmate')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#DC2626]/15 hover:bg-[#DC2626]/25 border border-[#EF4444]/60 text-[var(--app-text)] text-xs font-bold cursor-pointer anim-interactive whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5 text-[#F6C945]" />
                  <span>{t('animPreviewCheckmate')}</span>
                </button>
                <button
                  type="button"
                  data-testid="preview-toggle-check"
                  aria-pressed={previewCheckActive}
                  onClick={() => setPreviewCheckActive((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer anim-interactive whitespace-nowrap ${
                    previewCheckActive
                      ? 'bg-[#E04F4F]/20 border-[#E04F4F] text-[#FF8A8A]'
                      : 'bg-[var(--app-surface-2)] border-[var(--app-border)] text-[var(--app-text)] hover:border-[var(--app-border-strong)]'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{t('animPreviewCheck')}</span>
                </button>
              </div>
            </div>

            <div className="flex items-stretch gap-2 w-full md:w-[292px] shrink-0">
              <div
                aria-hidden="true"
                className="relative w-4 rounded-[4px] overflow-hidden border border-white/15 bg-[#232220] shrink-0"
              >
                <div
                  className="absolute inset-0 will-change-transform anim-eval-fill"
                  style={{
                    transform: `scaleY(${previewEvalScale})`,
                    transformOrigin: 'bottom center',
                    background: 'linear-gradient(180deg, #F8F6F1 0%, #DFDBD1 100%)',
                  }}
                />
                <div
                  className="absolute inset-x-0 h-[1.5px] bg-[var(--app-accent)] anim-eval-seam"
                  style={{ top: `${(1 - previewEvalScale) * 100}%` }}
                />
              </div>

              <div
                key={isCheckmatePreview ? `preview-board-mate-${previewStep}` : 'preview-board-steady'}
                data-testid="anim-preview-board"
                className={`relative flex-1 grid grid-cols-4 grid-rows-2 rounded-lg overflow-hidden border border-black/25 shadow-sm ${
                  isCheckmatePreview ? 'anim-board-checkmate-shake' : ''
                }`}
              >
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
                  const row = Math.floor(idx / 4);
                  const col = idx % 4;
                  const isLight = (row + col) % 2 === 0;
                  const isKnightHere = row === knightDestRow && col === knightDestCol;
                  const isBlackKingHere = row === 0 && col === 3;
                  const isTargetPawnWaiting = previewStep === 0 && row === 0 && col === 2;
                  const isLegalDotHere = row === 1 && col === 2 && !isKnightHere;
                  const isOriginHere =
                    previewStep > 0 && row === knightOriginRow && col === knightOriginCol;
                  const bg =
                    isKnightHere || isOriginHere
                      ? isLight
                        ? activeBoard.lastMoveLight
                        : activeBoard.lastMoveDark
                      : isLight
                        ? activeBoard.light
                        : activeBoard.dark;

                  return (
                    <div
                      key={idx}
                      data-preview-dead-king={isBlackKingHere && isCheckmatePreview ? 'true' : undefined}
                      className="relative aspect-square flex items-center justify-center p-1"
                      style={{ backgroundColor: bg }}
                    >
                      {isBlackKingHere && previewCheckActive && !isCheckmatePreview && (
                        <span
                          className="absolute inset-0 pointer-events-none anim-check-pulse"
                          style={{
                            background:
                              'radial-gradient(circle at center, rgba(224,48,48,0.88) 0%, rgba(224,48,48,0.45) 58%, rgba(224,48,48,0) 82%)',
                          }}
                        />
                      )}
                      {isBlackKingHere && isCheckmatePreview && (
                        <React.Fragment key={`preview-mate-vfx-${previewStep}`}>
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 pointer-events-none z-[5] anim-checkmate-ko-glow"
                            style={{
                              background:
                                'radial-gradient(circle at center, rgba(220,38,38,0.92) 0%, rgba(153,27,27,0.6) 58%, rgba(127,29,29,0.08) 88%)',
                            }}
                          />
                          <span
                            aria-hidden="true"
                            className="absolute inset-[10%] rounded-full border-2 border-[#EF4444] shadow-[0_0_12px_rgba(239,68,68,0.85)] pointer-events-none z-[14] anim-checkmate-ring-1"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute inset-[14%] rounded-full border-2 border-[#F6C945]/95 pointer-events-none z-[14] anim-checkmate-ring-2"
                          />
                          {PREVIEW_CHECKMATE_SPARKS.map((spark, sIdx) => (
                            <span
                              key={sIdx}
                              aria-hidden="true"
                              className={`absolute left-1/2 top-1/2 -ml-1 -mt-1 w-1.5 h-1.5 rounded-[2px] pointer-events-none z-[16] anim-checkmate-spark ${
                                spark.gold ? 'bg-[#F6C945]' : 'bg-[#F87171]'
                              }`}
                              style={
                                {
                                  '--spark-x': spark.x,
                                  '--spark-y': spark.y,
                                  '--spark-rot': spark.rot,
                                } as React.CSSProperties
                              }
                            />
                          ))}
                        </React.Fragment>
                      )}
                      {isLegalDotHere && (
                        <span
                          key={`dot-${previewStep}`}
                          className="w-[30%] h-[30%] rounded-full bg-black/25 pointer-events-none anim-dot-pop"
                        />
                      )}
                      {isBlackKingHere && (
                        <div
                          key={isCheckmatePreview ? `preview-dead-king-${previewStep}` : 'preview-king-alive'}
                          style={
                            isCheckmatePreview
                              ? ({ '--topple-dir': '-1' } as React.CSSProperties)
                              : undefined
                          }
                          className={`w-[84%] h-[84%] relative z-[15] pointer-events-none ${
                            isCheckmatePreview ? 'anim-king-topple' : ''
                          }`}
                        >
                          <ChessPiece type="k" color="b" pieceStyle={preferences.pieceStyle} />
                        </div>
                      )}
                      {isBlackKingHere && isCheckmatePreview && (
                        <span
                          key={`preview-dead-badge-${previewStep}`}
                          data-testid="preview-dead-king-badge"
                          aria-hidden="true"
                          className="absolute top-0.5 right-0.5 z-[22] w-4 h-4 rounded-full bg-[#DC2626] text-white border border-white/90 shadow flex items-center justify-center text-[10px] font-black leading-none pointer-events-none anim-dead-king-badge"
                        >
                          #
                        </span>
                      )}
                      {isTargetPawnWaiting && (
                        <div className="w-[80%] h-[80%] relative z-10 pointer-events-none opacity-85">
                          <ChessPiece type="p" color="b" pieceStyle={preferences.pieceStyle} />
                        </div>
                      )}

                      {isKnightHere && previewStep > 0 && (
                        <span
                          key={`preview-ripple-${previewStep}`}
                          aria-hidden="true"
                          className={`absolute inset-[14%] rounded-full border-2 pointer-events-none z-[12] anim-landing-ripple ${
                            previewMode === 'capture' ? 'border-[#F59E0B]/85' : 'border-white/70'
                          }`}
                        />
                      )}

                      {isKnightHere && previewStep > 0 && previewMode === 'capture' && (
                        <React.Fragment key={`preview-capture-${previewStep}`}>
                          <div
                            aria-hidden="true"
                            className="absolute inset-[8%] pointer-events-none z-[11] anim-capture-ghost"
                            style={
                              {
                                '--knock-x': knockX,
                                '--knock-y': knockY,
                                '--knock-rot': knockRot,
                              } as React.CSSProperties
                            }
                          >
                            <ChessPiece type="p" color="b" pieceStyle={preferences.pieceStyle} />
                          </div>
                          <span
                            aria-hidden="true"
                            className="absolute inset-[12%] rounded-full border-[3px] border-[#F59E0B]/90 pointer-events-none z-[13] anim-capture-ring"
                          />
                          {PREVIEW_SHARDS.map((shard, sIdx) => (
                            <span
                              key={sIdx}
                              aria-hidden="true"
                              className="absolute left-1/2 top-1/2 -ml-1 -mt-1 w-1.5 h-1.5 rounded-[2px] bg-[#F5C156] shadow-[0_0_6px_rgba(245,158,11,0.75)] pointer-events-none z-[14] anim-capture-shard"
                              style={
                                {
                                  '--shard-x': shard.x,
                                  '--shard-y': shard.y,
                                  '--shard-rot': shard.rot,
                                } as React.CSSProperties
                              }
                            />
                          ))}
                        </React.Fragment>
                      )}

                      {isKnightHere && (
                        <div
                          key={`knight-${previewStep}`}
                          style={
                            previewStep > 0
                              ? ({
                                  '--slide-x': knightSlideX,
                                  '--slide-y': knightSlideY,
                                  '--anim-tilt-sign': String(knightTiltSign),
                                } as React.CSSProperties)
                              : undefined
                          }
                          className={`w-[84%] h-[84%] relative z-[15] ${previewStep > 0 ? 'anim-piece-slide' : ''}`}
                        >
                          <ChessPiece type="n" color="w" pieceStyle={preferences.pieceStyle} />
                        </div>
                      )}

                      {isKnightHere && previewStep > 0 && !isCheckmatePreview && (
                        <div
                          key={`badge-${previewStep}`}
                          className="absolute top-0.5 right-0.5 z-20 pointer-events-none anim-badge-pop"
                        >
                          <MoveBadge
                            classification={previewMode === 'capture' ? 'brilliant' : previewAtDest ? 'great' : 'best'}
                            variant="board"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}

                {previewStep > 0 && (
                  <svg
                    key={`preview-trail-${previewStep}`}
                    viewBox="0 0 400 200"
                    className="absolute inset-0 w-full h-full pointer-events-none z-[12] anim-move-trail"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient
                        id={`preview-trail-grad-${previewStep}`}
                        gradientUnits="userSpaceOnUse"
                        x1={trailX1}
                        y1={trailY1}
                        x2={trailX2}
                        y2={trailY2}
                      >
                        <stop
                          offset="0%"
                          stopColor={previewMode === 'capture' ? '#F59E0B' : '#FFFFFF'}
                          stopOpacity="0.08"
                        />
                        <stop
                          offset="100%"
                          stopColor={previewMode === 'capture' ? '#FBBF24' : '#FFFFFF'}
                          stopOpacity="0.78"
                        />
                      </linearGradient>
                    </defs>
                    <circle
                      cx={trailX1}
                      cy={trailY1}
                      r="14"
                      fill={previewMode === 'capture' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255, 255, 255, 0.22)'}
                    />
                    <line
                      x1={trailX1}
                      y1={trailY1}
                      x2={trailX2}
                      y2={trailY2}
                      stroke={`url(#preview-trail-grad-${previewStep})`}
                      strokeWidth={previewMode === 'capture' ? '20' : '15'}
                      strokeLinecap="round"
                    />
                  </svg>
                )}

                {isCheckmatePreview && (
                  <div
                    key={`preview-mate-banner-${previewStep}`}
                    data-testid="preview-checkmate-banner"
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-2 z-[26] flex justify-center pointer-events-none px-2"
                  >
                    <div className="anim-checkmate-banner px-3 py-1 rounded bg-[#141311]/92 border border-[#F6C945]/70 shadow-lg flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rotate-45 bg-[#EF4444]" />
                      <span className="text-[10px] font-black tracking-[0.18em] uppercase text-[#FFF8E7]">
                        {t('checkmateBanner')}
                      </span>
                      <span className="w-1.5 h-1.5 rotate-45 bg-[#F6C945]" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('animIntensityHeading')}
              </h2>
              <button
                type="button"
                data-testid="reset-anim-preset"
                onClick={() => {
                  onUpdatePreferences(getAnimationPresetPatch(preferences.animationLevel));
                  triggerPreview('move');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('animResetPreset')}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {animationPresets.map((preset, idx) => {
                const active = preferences.animationLevel === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`anim-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      onUpdatePreferences(getAnimationPresetPatch(preset.id));
                      triggerPreview('move');
                    }}
                    style={{ '--stagger': idx } as React.CSSProperties}
                    className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 anim-card-stagger anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-[var(--app-text)]">{preset.name}</span>
                      {active && <Check className="w-4 h-4 text-[var(--app-accent)] shrink-0" />}
                    </div>
                    <p className="text-[11px] sm:text-xs text-[var(--app-text-muted)] leading-snug">{preset.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-label={t('animTypeHeading')} className="flex flex-col gap-3">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('animTypeHeading')}
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {pieceAnimTypes.map((typeOpt) => {
                const active = preferences.pieceAnimationType === typeOpt.id;
                return (
                  <button
                    key={typeOpt.id}
                    type="button"
                    data-testid={`anim-type-${typeOpt.id}`}
                    aria-pressed={active}
                    disabled={isOff}
                    onClick={() => {
                      onUpdatePreferences({ pieceAnimationType: typeOpt.id });
                      triggerPreview('move');
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 flex flex-col gap-2 anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={active ? 'text-[var(--app-accent)]' : 'text-[var(--app-text-muted)]'}>
                          {typeOpt.svg}
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[var(--app-text)] truncate">
                          {typeOpt.name}
                        </span>
                      </div>
                      {active && <Check className="w-3.5 h-3.5 text-[var(--app-accent)] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[var(--app-text-muted)] leading-snug">{typeOpt.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-label={t('animCaptureHeading')} className="flex flex-col gap-3">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('animCaptureHeading')}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {captureEffects.map((fx) => {
                const active = preferences.captureEffect === fx.id;
                return (
                  <button
                    key={fx.id}
                    type="button"
                    data-testid={`anim-capture-${fx.id}`}
                    aria-pressed={active}
                    disabled={isOff}
                    onClick={() => {
                      onUpdatePreferences({ captureEffect: fx.id });
                      triggerPreview('capture');
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 flex flex-col gap-1.5 anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={active ? 'text-[var(--app-accent)]' : 'text-[var(--app-text-muted)]'}>
                        {fx.svg}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-[var(--app-accent)] shrink-0" />}
                    </div>
                    <span className="text-xs font-extrabold text-[var(--app-text)] leading-tight">{fx.name}</span>
                    <p className="text-[11px] text-[var(--app-text-muted)] leading-snug">{fx.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section
            aria-label={t('animAdvancedHeading')}
            className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 sm:p-5 flex flex-col gap-5"
          >
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('animAdvancedHeading')}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="anim-piece-speed" className="text-xs font-bold text-[var(--app-text)]">
                    {t('animPieceSpeedLabel')}
                  </label>
                  <span
                    data-testid="anim-piece-speed-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.pieceSpeedMs} ms
                  </span>
                </div>
                <input
                  id="anim-piece-speed"
                  data-testid="anim-piece-speed-slider"
                  type="range"
                  min={PIECE_SPEED_MIN_MS}
                  max={PIECE_SPEED_MAX_MS}
                  step={5}
                  disabled={isOff}
                  value={preferences.pieceSpeedMs}
                  onChange={(e) => {
                    onUpdatePreferences({ pieceSpeedMs: Number(e.target.value) });
                    triggerPreview(previewMode);
                  }}
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animFastLabel')} ({PIECE_SPEED_MIN_MS}ms)</span>
                  <span>{t('animSlowLabel')} ({PIECE_SPEED_MAX_MS}ms)</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="anim-ui-speed" className="text-xs font-bold text-[var(--app-text)]">
                    {t('animUiSpeedLabel')}
                  </label>
                  <span
                    data-testid="anim-ui-speed-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.uiSpeedMultiplier.toFixed(2)}×
                  </span>
                </div>
                <input
                  id="anim-ui-speed"
                  data-testid="anim-ui-speed-slider"
                  type="range"
                  min={UI_SPEED_MIN}
                  max={UI_SPEED_MAX}
                  step={0.05}
                  disabled={isOff}
                  value={preferences.uiSpeedMultiplier}
                  onChange={(e) => onUpdatePreferences({ uiSpeedMultiplier: Number(e.target.value) })}
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animFastLabel')} ({UI_SPEED_MIN}×)</span>
                  <span>{t('animSlowLabel')} ({UI_SPEED_MAX}×)</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="anim-arc-height" className="text-xs font-bold text-[var(--app-text)]">
                    {t('animArcHeightLabel')}
                  </label>
                  <span
                    data-testid="anim-arc-height-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.pieceArcHeight}%
                  </span>
                </div>
                <input
                  id="anim-arc-height"
                  data-testid="anim-arc-height-slider"
                  type="range"
                  min={PIECE_ARC_HEIGHT_MIN}
                  max={PIECE_ARC_HEIGHT_MAX}
                  step={5}
                  disabled={isOff}
                  value={preferences.pieceArcHeight}
                  onChange={(e) => {
                    onUpdatePreferences({ pieceArcHeight: Number(e.target.value) });
                    triggerPreview('move');
                  }}
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animLowLabel')} ({PIECE_ARC_HEIGHT_MIN}%)</span>
                  <span>{t('animHighLabel')} ({PIECE_ARC_HEIGHT_MAX}%)</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="anim-impact-intensity" className="text-xs font-bold text-[var(--app-text)]">
                    {t('animImpactIntensityLabel')}
                  </label>
                  <span
                    data-testid="anim-impact-intensity-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.impactIntensity}%
                  </span>
                </div>
                <input
                  id="anim-impact-intensity"
                  data-testid="anim-impact-intensity-slider"
                  type="range"
                  min={IMPACT_INTENSITY_MIN}
                  max={IMPACT_INTENSITY_MAX}
                  step={5}
                  disabled={isOff}
                  value={preferences.impactIntensity}
                  onChange={(e) => {
                    onUpdatePreferences({ impactIntensity: Number(e.target.value) });
                    triggerPreview('capture');
                  }}
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animSubtleScaleLabel')} ({IMPACT_INTENSITY_MIN}%)</span>
                  <span>{t('animBoldScaleLabel')} ({IMPACT_INTENSITY_MAX}%)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-3 border-t border-[var(--app-border)]">
              <span className="text-xs font-bold text-[var(--app-text)]">{t('animEasingHeading')}</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {easingOptions.map((opt) => {
                  const active = preferences.animationEasing === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`anim-easing-${opt.id}`}
                      aria-pressed={active}
                      disabled={isOff}
                      onClick={() => {
                        onUpdatePreferences({ animationEasing: opt.id });
                        triggerPreview('move');
                      }}
                      className={`px-3 py-2.5 rounded-xl border flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 anim-interactive ${
                        active
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-text)]'
                          : 'border-[var(--app-border)] bg-[var(--app-surface-2)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] hover:border-[var(--app-border-strong)]'
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 20"
                        className={`w-5 h-4 shrink-0 ${active ? 'text-[var(--app-accent)]' : 'text-[var(--app-text-subtle)]'}`}
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d={opt.svgPath}
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="text-xs font-bold truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 sm:p-5 flex flex-col gap-3">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('animTogglesHeading')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {[
                {
                  id: 'piece-motion',
                  label: t('animPieceSlideToggle'),
                  desc: t('animPieceSlideDesc'),
                  checked: preferences.pieceMoveAnimation,
                  toggle: () => {
                    onUpdatePreferences({ pieceMoveAnimation: !preferences.pieceMoveAnimation });
                    triggerPreview('move');
                  },
                },
                {
                  id: 'piece-lift',
                  label: t('animPieceLiftToggle'),
                  desc: t('animPieceLiftDesc'),
                  checked: preferences.pieceLiftEffect,
                  toggle: () => {
                    onUpdatePreferences({ pieceLiftEffect: !preferences.pieceLiftEffect });
                    triggerPreview('move');
                  },
                },
                {
                  id: 'move-trail',
                  label: t('animMoveTrailToggle'),
                  desc: t('animMoveTrailDesc'),
                  checked: preferences.moveTrailEffect,
                  toggle: () => {
                    onUpdatePreferences({ moveTrailEffect: !preferences.moveTrailEffect });
                    triggerPreview('move');
                  },
                },
                {
                  id: 'landing-ripple',
                  label: t('animLandingRippleToggle'),
                  desc: t('animLandingRippleDesc'),
                  checked: preferences.landingRippleEffect,
                  toggle: () => {
                    onUpdatePreferences({ landingRippleEffect: !preferences.landingRippleEffect });
                    triggerPreview('move');
                  },
                },
                {
                  id: 'castle-sync',
                  label: t('animCastleSyncToggle'),
                  desc: t('animCastleSyncDesc'),
                  checked: preferences.castleRookAnimation,
                  toggle: () =>
                    onUpdatePreferences({ castleRookAnimation: !preferences.castleRookAnimation }),
                },
                {
                  id: 'promotion-fx',
                  label: t('animPromotionFxToggle'),
                  desc: t('animPromotionFxDesc'),
                  checked: preferences.promotionEffect,
                  toggle: () => onUpdatePreferences({ promotionEffect: !preferences.promotionEffect }),
                },
                {
                  id: 'checkmate-anim',
                  label: t('animCheckmateToggle'),
                  desc: t('animCheckmateDesc'),
                  checked: preferences.checkmateAnimation,
                  toggle: () => {
                    const next = !preferences.checkmateAnimation;
                    onUpdatePreferences({ checkmateAnimation: next });
                    if (next) triggerPreview('checkmate');
                  },
                },
                {
                  id: 'badge-pop',
                  label: t('animBadgePopToggle'),
                  desc: t('animBadgePopDesc'),
                  checked: preferences.badgePopAnimation,
                  toggle: () => {
                    onUpdatePreferences({ badgePopAnimation: !preferences.badgePopAnimation });
                    triggerPreview('move');
                  },
                },
                {
                  id: 'board-highlights',
                  label: t('animBoardHighlightsToggle'),
                  desc: t('animBoardHighlightsDesc'),
                  checked: preferences.boardHighlightsAnimation,
                  toggle: () => {
                    onUpdatePreferences({ boardHighlightsAnimation: !preferences.boardHighlightsAnimation });
                    setPreviewCheckActive(true);
                  },
                },
                {
                  id: 'eval-bar-motion',
                  label: t('animEvalBarToggle'),
                  desc: t('animEvalBarDesc'),
                  checked: preferences.evalBarAnimation,
                  toggle: () => {
                    onUpdatePreferences({ evalBarAnimation: !preferences.evalBarAnimation });
                    triggerPreview('move');
                  },
                },
                {
                  id: 'ui-transitions',
                  label: t('animUiTransitionsToggle'),
                  desc: t('animUiTransitionsDesc'),
                  checked: preferences.uiTransitions,
                  toggle: () => onUpdatePreferences({ uiTransitions: !preferences.uiTransitions }),
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="switch"
                  data-testid={`anim-toggle-${opt.id}`}
                  aria-checked={opt.checked}
                  disabled={isOff}
                  onClick={opt.toggle}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] hover:border-[var(--app-border-strong)] disabled:opacity-45 transition-colors text-left cursor-pointer anim-interactive"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--app-text)]">{opt.label}</div>
                    <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5 leading-snug">{opt.desc}</div>
                  </div>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      opt.checked && !isOff ? 'bg-[var(--app-accent)]' : 'bg-black/30'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        opt.checked && !isOff ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div
          key="anim-domain-ui-panel"
          data-testid="ui-animation-studio"
          className="flex flex-col gap-5 anim-panel-fade"
        >
          <div className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-col gap-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-extrabold text-[var(--app-text)]">
                  {t('uiAnimPreviewTitle')}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[var(--app-accent)] font-bold">
                  {isUiOff
                    ? '0ms'
                    : `${activeUiStyle.name} · ${preferences.uiSpeedMultiplier.toFixed(2)}× · ${preferences.uiStaggerDelayMs}ms`}
                </span>
              </div>
              <p className="text-xs text-[var(--app-text-muted)] max-w-[440px] leading-relaxed">
                {t('uiAnimPreviewDesc')}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="ui-preview-switch-page"
                  onClick={triggerUiPagePreview}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)] text-[var(--app-accent-fg)] text-xs font-extrabold cursor-pointer anim-interactive whitespace-nowrap"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>{t('uiAnimPreviewPageBtn')}</span>
                </button>
                <button
                  type="button"
                  data-testid="ui-preview-replay-stagger"
                  onClick={() => setUiPreviewStaggerKey((k) => k + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--app-surface-2)] hover:bg-[var(--app-surface-hover)] border border-[var(--app-border)] hover:border-[var(--app-accent)] text-[var(--app-text)] text-xs font-bold cursor-pointer anim-interactive whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--app-accent)]" />
                  <span>{t('uiAnimPreviewStaggerBtn')}</span>
                </button>
                <button
                  type="button"
                  data-testid="ui-preview-toggle-modal"
                  aria-pressed={uiPreviewModalOpen}
                  onClick={() => setUiPreviewModalOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer anim-interactive whitespace-nowrap ${
                    uiPreviewModalOpen
                      ? 'bg-[var(--app-accent-soft)] border-[var(--app-accent)] text-[var(--app-text)]'
                      : 'bg-[var(--app-surface-2)] border-[var(--app-border)] text-[var(--app-text)] hover:border-[var(--app-border-strong)]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 text-[var(--app-accent)]" />
                  <span>{t('uiAnimPreviewModalBtn')}</span>
                </button>
              </div>
            </div>

            <div
              data-testid="ui-motion-preview-stage"
              className="relative w-full lg:w-[340px] shrink-0 rounded-xl bg-[var(--app-bg)] border border-[var(--app-border)] p-3 overflow-hidden shadow-xs"
            >
              <div
                key={`ui-stage-page-${uiPreviewPageIdx}-${preferences.uiTransitionStyle}`}
                className="flex flex-col gap-2 anim-view-enter"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--app-border)]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-[var(--app-accent)]" />
                    <span className="text-xs font-extrabold text-[var(--app-text)] truncate">
                      {currentUiPreviewPage.title}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[var(--app-surface-2)] border border-[var(--app-border)] text-[10px] font-mono font-bold text-[var(--app-accent)]">
                    {currentUiPreviewPage.badge}
                  </span>
                </div>

                <div
                  key={`ui-stage-cards-${uiPreviewStaggerKey}`}
                  className="flex flex-col gap-1.5"
                >
                  {currentUiPreviewPage.cards.map((card, cIdx) => (
                    <div
                      key={card.label}
                      style={{ '--stagger': cIdx } as React.CSSProperties}
                      className="px-2.5 py-2 rounded-lg bg-[var(--app-surface)] border border-[var(--app-border)] hover:border-[var(--app-accent)] flex items-center justify-between gap-2 cursor-pointer group anim-card-stagger anim-interactive"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[var(--app-text)] truncate">
                          {card.label}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--app-text-muted)] truncate">
                          {card.meta}
                        </div>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--app-text-muted)] group-hover:text-[var(--app-accent)] shrink-0 anim-chevron-nudge" />
                    </div>
                  ))}
                </div>
              </div>

              {uiPreviewModalOpen && (
                <div
                  data-testid="ui-preview-modal-overlay"
                  onClick={() => setUiPreviewModalOpen(false)}
                  className="absolute inset-0 z-20 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 cursor-pointer anim-backdrop-enter"
                >
                  <div className="w-full max-w-[235px] rounded-xl bg-[var(--app-surface)] border border-[var(--app-accent)] p-3 shadow-lg flex flex-col gap-1.5 anim-modal-enter">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--app-text)]">
                        {activeUiStyle.name}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-[var(--app-accent)]">
                        {preferences.uiSpeedMultiplier.toFixed(2)}×
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--app-text-muted)] leading-snug">
                      {activeUiStyle.desc}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
                {t('uiAnimPresetHeading')}
              </h2>
              <button
                type="button"
                data-testid="reset-ui-anim-preset"
                onClick={() => {
                  onUpdatePreferences(getUiAnimationPresetPatch(preferences.uiAnimationLevel));
                  setUiPreviewStaggerKey((k) => k + 1);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--app-accent)] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('animResetPreset')}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {animationPresets.map((preset, idx) => {
                const active = preferences.uiAnimationLevel === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`ui-anim-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      onUpdatePreferences(getUiAnimationPresetPatch(preset.id));
                      setUiPreviewStaggerKey((k) => k + 1);
                    }}
                    style={{ '--stagger': idx } as React.CSSProperties}
                    className={`p-3.5 sm:p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 anim-card-stagger anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-[var(--app-text)]">{preset.name}</span>
                      {active && <Check className="w-4 h-4 text-[var(--app-accent)] shrink-0" />}
                    </div>
                    <p className="text-[11px] sm:text-xs text-[var(--app-text-muted)] leading-snug">
                      {preset.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-label={t('uiTransitionStyleHeading')} className="flex flex-col gap-3">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('uiTransitionStyleHeading')}
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {uiTransitionStyles.map((styleOpt) => {
                const active = preferences.uiTransitionStyle === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    data-testid={`ui-transition-style-${styleOpt.id}`}
                    aria-pressed={active}
                    disabled={isUiOff}
                    onClick={() => {
                      onUpdatePreferences({ uiTransitionStyle: styleOpt.id });
                      triggerUiPagePreview();
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 flex flex-col gap-2 anim-interactive ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                        : 'border-[var(--app-border)] bg-[var(--app-surface)] hover:border-[var(--app-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={active ? 'text-[var(--app-accent)]' : 'text-[var(--app-text-muted)]'}>
                          {styleOpt.svg}
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[var(--app-text)] truncate">
                          {styleOpt.name}
                        </span>
                      </div>
                      {active && <Check className="w-3.5 h-3.5 text-[var(--app-accent)] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[var(--app-text-muted)] leading-snug">
                      {styleOpt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <section
            aria-label={t('uiTuningHeading')}
            className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 sm:p-5 flex flex-col gap-5"
          >
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('uiTuningHeading')}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="ui-tab-speed-slider" className="text-xs font-bold text-[var(--app-text)]">
                    {t('animUiSpeedLabel')}
                  </label>
                  <span
                    data-testid="ui-tab-speed-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.uiSpeedMultiplier.toFixed(2)}×
                  </span>
                </div>
                <input
                  id="ui-tab-speed-slider"
                  data-testid="ui-tab-speed-slider"
                  type="range"
                  min={UI_SPEED_MIN}
                  max={UI_SPEED_MAX}
                  step={0.05}
                  disabled={isUiOff}
                  value={preferences.uiSpeedMultiplier}
                  onChange={(e) => {
                    onUpdatePreferences({ uiSpeedMultiplier: Number(e.target.value) });
                    setUiPreviewStaggerKey((k) => k + 1);
                  }}
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animFastLabel')} ({UI_SPEED_MIN}×)</span>
                  <span>{t('animSlowLabel')} ({UI_SPEED_MAX}×)</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="ui-stagger-delay-slider" className="text-xs font-bold text-[var(--app-text)]">
                    {t('uiStaggerDelayLabel')}
                  </label>
                  <span
                    data-testid="ui-stagger-delay-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.uiStaggerDelayMs} ms
                  </span>
                </div>
                <input
                  id="ui-stagger-delay-slider"
                  data-testid="ui-stagger-delay-slider"
                  type="range"
                  min={UI_STAGGER_MIN_MS}
                  max={UI_STAGGER_MAX_MS}
                  step={2}
                  disabled={isUiOff || !preferences.uiStaggerAnimation}
                  value={preferences.uiStaggerDelayMs}
                  onChange={(e) => {
                    onUpdatePreferences({ uiStaggerDelayMs: Number(e.target.value) });
                    setUiPreviewStaggerKey((k) => k + 1);
                  }}
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animFastLabel')} ({UI_STAGGER_MIN_MS}ms)</span>
                  <span>{t('animSlowLabel')} ({UI_STAGGER_MAX_MS}ms)</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="ui-micro-lift-slider" className="text-xs font-bold text-[var(--app-text)]">
                    {t('uiMicroLiftLabel')}
                  </label>
                  <span
                    data-testid="ui-micro-lift-value"
                    className="text-xs font-mono tabular-nums font-bold text-[var(--app-accent)]"
                  >
                    {preferences.uiMicroLiftPx} px
                  </span>
                </div>
                <input
                  id="ui-micro-lift-slider"
                  data-testid="ui-micro-lift-slider"
                  type="range"
                  min={UI_MICRO_LIFT_MIN_PX}
                  max={UI_MICRO_LIFT_MAX_PX}
                  step={0.5}
                  disabled={isUiOff || !preferences.uiHoverMicroMotion}
                  value={preferences.uiMicroLiftPx}
                  onChange={(e) =>
                    onUpdatePreferences({ uiMicroLiftPx: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--app-accent)] cursor-pointer disabled:opacity-40"
                />
                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--app-text-subtle)]">
                  <span>{t('animLowLabel')} ({UI_MICRO_LIFT_MIN_PX}px)</span>
                  <span>{t('animHighLabel')} ({UI_MICRO_LIFT_MAX_PX}px)</span>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-[var(--app-surface)] border border-[var(--app-border)] rounded-xl p-4 sm:p-5 flex flex-col gap-3">
            <h2 className="text-xs font-bold tracking-wide text-[var(--app-text-muted)]">
              {t('uiChannelsHeading')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {[
                {
                  id: 'ui-master',
                  label: t('animUiTransitionsToggle'),
                  desc: t('animUiTransitionsDesc'),
                  checked: preferences.uiTransitions,
                  disabled: preferences.uiAnimationLevel === 'off',
                  toggle: () =>
                    onUpdatePreferences({ uiTransitions: !preferences.uiTransitions }),
                },
                {
                  id: 'ui-page',
                  label: t('uiPageTransitionToggle'),
                  desc: t('uiPageTransitionDesc'),
                  checked: preferences.uiPageTransition,
                  disabled: isUiOff,
                  toggle: () => {
                    onUpdatePreferences({ uiPageTransition: !preferences.uiPageTransition });
                    triggerUiPagePreview();
                  },
                },
                {
                  id: 'ui-stagger',
                  label: t('uiStaggerToggle'),
                  desc: t('uiStaggerDesc'),
                  checked: preferences.uiStaggerAnimation,
                  disabled: isUiOff,
                  toggle: () => {
                    onUpdatePreferences({ uiStaggerAnimation: !preferences.uiStaggerAnimation });
                    setUiPreviewStaggerKey((k) => k + 1);
                  },
                },
                {
                  id: 'ui-modal',
                  label: t('uiModalToggle'),
                  desc: t('uiModalDesc'),
                  checked: preferences.uiModalAnimation,
                  disabled: isUiOff,
                  toggle: () => {
                    const next = !preferences.uiModalAnimation;
                    onUpdatePreferences({ uiModalAnimation: next });
                    if (next) setUiPreviewModalOpen(true);
                  },
                },
                {
                  id: 'ui-micro',
                  label: t('uiHoverMicroToggle'),
                  desc: t('uiHoverMicroDesc'),
                  checked: preferences.uiHoverMicroMotion,
                  disabled: isUiOff,
                  toggle: () =>
                    onUpdatePreferences({ uiHoverMicroMotion: !preferences.uiHoverMicroMotion }),
                },
                {
                  id: 'ui-theme',
                  label: t('uiThemeTransitionToggle'),
                  desc: t('uiThemeTransitionDesc'),
                  checked: preferences.uiThemeTransition,
                  disabled: isUiOff,
                  toggle: () =>
                    onUpdatePreferences({ uiThemeTransition: !preferences.uiThemeTransition }),
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="switch"
                  data-testid={`anim-toggle-${opt.id}`}
                  aria-checked={opt.checked}
                  disabled={opt.disabled}
                  onClick={opt.toggle}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--app-surface-2)] border border-[var(--app-border)] hover:border-[var(--app-border-strong)] disabled:opacity-45 transition-colors text-left cursor-pointer anim-interactive"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--app-text)]">{opt.label}</div>
                    <div className="text-[11px] text-[var(--app-text-muted)] mt-0.5 leading-snug">
                      {opt.desc}
                    </div>
                  </div>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      opt.checked && !opt.disabled ? 'bg-[var(--app-accent)]' : 'bg-black/30'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        opt.checked && !opt.disabled ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
