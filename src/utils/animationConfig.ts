export type AnimationLevelId = 'off' | 'subtle' | 'smooth' | 'expressive';
export type AnimationEasingId =
  | 'linear'
  | 'ease-out'
  | 'smooth'
  | 'snappy'
  | 'spring'
  | 'cinematic';

export type PieceAnimationTypeId = 'glide' | 'arc' | 'snap' | 'slam' | 'hop' | 'warp';
export type CaptureEffectId = 'ring' | 'shatter' | 'knockback' | 'vaporize' | 'none';
export type UiTransitionStyleId = 'slide' | 'scale' | 'fade' | 'pop';

export const ANIMATION_LEVELS = ['off', 'subtle', 'smooth', 'expressive'] as const;
export const ANIMATION_EASINGS = [
  'linear',
  'ease-out',
  'smooth',
  'snappy',
  'spring',
  'cinematic',
] as const;
export const PIECE_ANIMATION_TYPES = ['glide', 'arc', 'snap', 'slam', 'hop', 'warp'] as const;
export const CAPTURE_EFFECT_TYPES = ['ring', 'shatter', 'knockback', 'vaporize', 'none'] as const;
export const UI_TRANSITION_STYLES = ['slide', 'scale', 'fade', 'pop'] as const;

export const PIECE_SPEED_MIN_MS = 60;
export const PIECE_SPEED_MAX_MS = 420;
export const UI_SPEED_MIN = 0.4;
export const UI_SPEED_MAX = 1.8;
export const PIECE_ARC_HEIGHT_MIN = 0;
export const PIECE_ARC_HEIGHT_MAX = 200;
export const IMPACT_INTENSITY_MIN = 0;
export const IMPACT_INTENSITY_MAX = 200;
export const UI_STAGGER_MIN_MS = 0;
export const UI_STAGGER_MAX_MS = 90;
export const UI_MICRO_LIFT_MIN_PX = 0;
export const UI_MICRO_LIFT_MAX_PX = 6;

export interface AnimationSettings {
  animationLevel: AnimationLevelId;
  pieceAnimationType?: PieceAnimationTypeId;
  captureEffect?: CaptureEffectId;
  pieceSpeedMs: number;
  uiSpeedMultiplier: number;
  animationEasing: AnimationEasingId;
  pieceArcHeight?: number;
  impactIntensity?: number;
  pieceMoveAnimation: boolean;
  pieceLiftEffect: boolean;
  moveTrailEffect?: boolean;
  landingRippleEffect?: boolean;
  castleRookAnimation?: boolean;
  promotionEffect?: boolean;
  checkmateAnimation?: boolean;
  badgePopAnimation: boolean;
  boardHighlightsAnimation: boolean;
  evalBarAnimation: boolean;
  uiTransitions: boolean;
  uiAnimationLevel?: AnimationLevelId;
  uiTransitionStyle?: UiTransitionStyleId;
  uiStaggerDelayMs?: number;
  uiMicroLiftPx?: number;
  uiPageTransition?: boolean;
  uiStaggerAnimation?: boolean;
  uiModalAnimation?: boolean;
  uiHoverMicroMotion?: boolean;
  uiThemeTransition?: boolean;
}

export interface FullAnimationSettings extends AnimationSettings {
  pieceAnimationType: PieceAnimationTypeId;
  captureEffect: CaptureEffectId;
  pieceArcHeight: number;
  impactIntensity: number;
  moveTrailEffect: boolean;
  landingRippleEffect: boolean;
  castleRookAnimation: boolean;
  promotionEffect: boolean;
  checkmateAnimation: boolean;
  uiAnimationLevel: AnimationLevelId;
  uiTransitionStyle: UiTransitionStyleId;
  uiStaggerDelayMs: number;
  uiMicroLiftPx: number;
  uiPageTransition: boolean;
  uiStaggerAnimation: boolean;
  uiModalAnimation: boolean;
  uiHoverMicroMotion: boolean;
  uiThemeTransition: boolean;
}

export const ANIMATION_EASING_CURVES: Record<AnimationEasingId, string> = {
  linear: 'linear',
  'ease-out': 'cubic-bezier(0.22, 1, 0.36, 1)',
  smooth: 'cubic-bezier(0.16, 1, 0.3, 1)',
  snappy: 'cubic-bezier(0.08, 0.96, 0.22, 1)',
  spring: 'cubic-bezier(0.22, 1.32, 0.36, 1)',
  cinematic: 'cubic-bezier(0.32, 0, 0.15, 1)',
};

export interface UiAnimationPresetConfig {
  uiAnimationLevel: AnimationLevelId;
  uiTransitionStyle: UiTransitionStyleId;
  uiSpeedMultiplier: number;
  uiStaggerDelayMs: number;
  uiMicroLiftPx: number;
  uiTransitions: boolean;
  uiPageTransition: boolean;
  uiStaggerAnimation: boolean;
  uiModalAnimation: boolean;
  uiHoverMicroMotion: boolean;
  uiThemeTransition: boolean;
}

export const UI_ANIMATION_PRESET_DEFAULTS: Record<AnimationLevelId, UiAnimationPresetConfig> = {
  off: {
    uiAnimationLevel: 'off',
    uiTransitionStyle: 'fade',
    uiSpeedMultiplier: 1,
    uiStaggerDelayMs: 0,
    uiMicroLiftPx: 0,
    uiTransitions: false,
    uiPageTransition: false,
    uiStaggerAnimation: false,
    uiModalAnimation: false,
    uiHoverMicroMotion: false,
    uiThemeTransition: false,
  },
  subtle: {
    uiAnimationLevel: 'subtle',
    uiTransitionStyle: 'fade',
    uiSpeedMultiplier: 0.72,
    uiStaggerDelayMs: 22,
    uiMicroLiftPx: 1,
    uiTransitions: true,
    uiPageTransition: true,
    uiStaggerAnimation: true,
    uiModalAnimation: true,
    uiHoverMicroMotion: true,
    uiThemeTransition: true,
  },
  smooth: {
    uiAnimationLevel: 'smooth',
    uiTransitionStyle: 'slide',
    uiSpeedMultiplier: 1,
    uiStaggerDelayMs: 36,
    uiMicroLiftPx: 2,
    uiTransitions: true,
    uiPageTransition: true,
    uiStaggerAnimation: true,
    uiModalAnimation: true,
    uiHoverMicroMotion: true,
    uiThemeTransition: true,
  },
  expressive: {
    uiAnimationLevel: 'expressive',
    uiTransitionStyle: 'pop',
    uiSpeedMultiplier: 1.25,
    uiStaggerDelayMs: 48,
    uiMicroLiftPx: 3.5,
    uiTransitions: true,
    uiPageTransition: true,
    uiStaggerAnimation: true,
    uiModalAnimation: true,
    uiHoverMicroMotion: true,
    uiThemeTransition: true,
  },
};

export const ANIMATION_PRESET_DEFAULTS: Record<AnimationLevelId, FullAnimationSettings> = {
  off: {
    animationLevel: 'off',
    pieceAnimationType: 'glide',
    captureEffect: 'none',
    pieceSpeedMs: 185,
    animationEasing: 'smooth',
    pieceArcHeight: 0,
    impactIntensity: 0,
    pieceMoveAnimation: false,
    pieceLiftEffect: false,
    moveTrailEffect: false,
    landingRippleEffect: false,
    castleRookAnimation: false,
    promotionEffect: false,
    checkmateAnimation: false,
    badgePopAnimation: false,
    boardHighlightsAnimation: false,
    evalBarAnimation: false,
    ...UI_ANIMATION_PRESET_DEFAULTS.off,
  },
  subtle: {
    animationLevel: 'subtle',
    pieceAnimationType: 'glide',
    captureEffect: 'ring',
    pieceSpeedMs: 115,
    animationEasing: 'ease-out',
    pieceArcHeight: 45,
    impactIntensity: 65,
    pieceMoveAnimation: true,
    pieceLiftEffect: false,
    moveTrailEffect: false,
    landingRippleEffect: true,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    ...UI_ANIMATION_PRESET_DEFAULTS.subtle,
  },
  smooth: {
    animationLevel: 'smooth',
    pieceAnimationType: 'arc',
    captureEffect: 'ring',
    pieceSpeedMs: 185,
    animationEasing: 'smooth',
    pieceArcHeight: 100,
    impactIntensity: 100,
    pieceMoveAnimation: true,
    pieceLiftEffect: true,
    moveTrailEffect: true,
    landingRippleEffect: true,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    ...UI_ANIMATION_PRESET_DEFAULTS.smooth,
  },
  expressive: {
    animationLevel: 'expressive',
    pieceAnimationType: 'slam',
    captureEffect: 'shatter',
    pieceSpeedMs: 245,
    animationEasing: 'spring',
    pieceArcHeight: 150,
    impactIntensity: 145,
    pieceMoveAnimation: true,
    pieceLiftEffect: true,
    moveTrailEffect: true,
    landingRippleEffect: true,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    ...UI_ANIMATION_PRESET_DEFAULTS.expressive,
  },
};

export function isValidAnimationLevel(value: unknown): value is AnimationLevelId {
  return typeof value === 'string' && (ANIMATION_LEVELS as readonly string[]).includes(value);
}

export function isValidAnimationEasing(value: unknown): value is AnimationEasingId {
  return typeof value === 'string' && (ANIMATION_EASINGS as readonly string[]).includes(value);
}

export function isValidPieceAnimationType(value: unknown): value is PieceAnimationTypeId {
  return typeof value === 'string' && (PIECE_ANIMATION_TYPES as readonly string[]).includes(value);
}

export function isValidCaptureEffect(value: unknown): value is CaptureEffectId {
  return typeof value === 'string' && (CAPTURE_EFFECT_TYPES as readonly string[]).includes(value);
}

export function isValidUiTransitionStyle(value: unknown): value is UiTransitionStyleId {
  return typeof value === 'string' && (UI_TRANSITION_STYLES as readonly string[]).includes(value);
}

export function clampPieceSpeedMs(value: number): number {
  if (!Number.isFinite(value)) return 185;
  return Math.min(PIECE_SPEED_MAX_MS, Math.max(PIECE_SPEED_MIN_MS, Math.round(value)));
}

export function clampUiSpeedMultiplier(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.min(UI_SPEED_MAX, Math.max(UI_SPEED_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function clampPieceArcHeight(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.min(PIECE_ARC_HEIGHT_MAX, Math.max(PIECE_ARC_HEIGHT_MIN, Math.round(value)));
}

export function clampImpactIntensity(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.min(IMPACT_INTENSITY_MAX, Math.max(IMPACT_INTENSITY_MIN, Math.round(value)));
}

export function clampUiStaggerMs(value: number): number {
  if (!Number.isFinite(value)) return 36;
  return Math.min(UI_STAGGER_MAX_MS, Math.max(UI_STAGGER_MIN_MS, Math.round(value)));
}

export function clampUiMicroLiftPx(value: number): number {
  if (!Number.isFinite(value)) return 2;
  const clamped = Math.min(UI_MICRO_LIFT_MAX_PX, Math.max(UI_MICRO_LIFT_MIN_PX, value));
  return Math.round(clamped * 10) / 10;
}

export function getAnimationPresetPatch(level: AnimationLevelId): FullAnimationSettings {
  return { ...ANIMATION_PRESET_DEFAULTS[level] };
}

export function getBoardAnimationPresetPatch(level: AnimationLevelId): Partial<FullAnimationSettings> {
  const preset = ANIMATION_PRESET_DEFAULTS[level];
  return {
    animationLevel: preset.animationLevel,
    pieceAnimationType: preset.pieceAnimationType,
    captureEffect: preset.captureEffect,
    pieceSpeedMs: preset.pieceSpeedMs,
    animationEasing: preset.animationEasing,
    pieceArcHeight: preset.pieceArcHeight,
    impactIntensity: preset.impactIntensity,
    pieceMoveAnimation: preset.pieceMoveAnimation,
    pieceLiftEffect: preset.pieceLiftEffect,
    moveTrailEffect: preset.moveTrailEffect,
    landingRippleEffect: preset.landingRippleEffect,
    castleRookAnimation: preset.castleRookAnimation,
    promotionEffect: preset.promotionEffect,
    checkmateAnimation: preset.checkmateAnimation,
    badgePopAnimation: preset.badgePopAnimation,
    boardHighlightsAnimation: preset.boardHighlightsAnimation,
    evalBarAnimation: preset.evalBarAnimation,
  };
}

export function getUiAnimationPresetPatch(level: AnimationLevelId): UiAnimationPresetConfig {
  return { ...UI_ANIMATION_PRESET_DEFAULTS[level] };
}

function trimFloat(num: number, decimals = 2): string {
  const fixed = num.toFixed(decimals);
  return String(Number(fixed));
}

export interface ResolvedAnimationTokens {
  cssVars: {
    '--anim-mult': string;
    '--anim-piece-ms': string;
    '--anim-eval-ms': string;
    '--anim-capture-ms': string;
    '--anim-ripple-ms': string;
    '--anim-ease': string;
    '--anim-piece-ease': string;
    '--anim-piece-lift-scale': string;
    '--anim-piece-lift-shadow': string;
    '--anim-arc-lift': string;
    '--anim-hop-lift': string;
    '--anim-tilt-max': string;
    '--anim-impact-scale': string;
    '--anim-impact-opacity': string;
    '--anim-trail-opacity': string;
    '--anim-stagger-ms': string;
    '--anim-lift-px': string;
    '--anim-press-scale': string;
  };
  dataset: {
    animationLevel: AnimationLevelId;
    pieceAnimType: PieceAnimationTypeId;
    captureEffect: CaptureEffectId;
    pieceMotion: 'on' | 'off';
    pieceLift: 'on' | 'off';
    moveTrail: 'on' | 'off';
    landingRipple: 'on' | 'off';
    castleAnim: 'on' | 'off';
    promotionFx: 'on' | 'off';
    checkmateAnim: 'on' | 'off';
    badgeMotion: 'on' | 'off';
    highlightMotion: 'on' | 'off';
    evalMotion: 'on' | 'off';
    uiTransitions: 'on' | 'off';
    uiAnimationLevel: AnimationLevelId;
    uiTransitionStyle: UiTransitionStyleId;
    uiPageMotion: 'on' | 'off';
    uiStagger: 'on' | 'off';
    uiModalMotion: 'on' | 'off';
    uiMicroMotion: 'on' | 'off';
    uiThemeMotion: 'on' | 'off';
  };
}

export function resolveAnimationTokens(settings: AnimationSettings): ResolvedAnimationTokens {
  const isBoardOff = settings.animationLevel === 'off';
  const pieceMs = clampPieceSpeedMs(settings.pieceSpeedMs);
  const uiMult = clampUiSpeedMultiplier(settings.uiSpeedMultiplier);
  const easing = isValidAnimationEasing(settings.animationEasing)
    ? ANIMATION_EASING_CURVES[settings.animationEasing]
    : ANIMATION_EASING_CURVES.smooth;
  const pieceAnimType = isValidPieceAnimationType(settings.pieceAnimationType)
    ? settings.pieceAnimationType
    : 'arc';
  const captureEffect = isValidCaptureEffect(settings.captureEffect)
    ? settings.captureEffect
    : 'ring';
  const arcPct = isBoardOff ? 0 : clampPieceArcHeight(settings.pieceArcHeight ?? 100) / 100;
  const impactPct = isBoardOff ? 0 : clampImpactIntensity(settings.impactIntensity ?? 100) / 100;

  const evalMs = Math.round(440 * uiMult);
  const captureMs = Math.round(Math.max(150, pieceMs * 1.45));
  const rippleMs = Math.round(Math.max(180, pieceMs * 1.55));
  const liftActive = !isBoardOff && settings.pieceMoveAnimation && settings.pieceLiftEffect && arcPct > 0;
  const liftScale = liftActive ? trimFloat(1 + 0.09 * arcPct, 2) : '1';
  const arcLiftPx = trimFloat(-18 * arcPct, 1);
  const hopLiftPx = trimFloat(-28 * arcPct, 1);
  const tiltDeg = trimFloat(6.5 * arcPct, 1);
  const impactScale = isBoardOff ? '0' : trimFloat(0.45 + 0.65 * impactPct, 2);
  const impactOpacity = isBoardOff ? '0' : trimFloat(Math.min(1, 0.35 + 0.58 * impactPct), 2);

  const moveTrailOn = !isBoardOff && settings.pieceMoveAnimation && (settings.moveTrailEffect ?? true);
  const trailOpacity = moveTrailOn ? trimFloat(Math.min(0.95, 0.25 + 0.45 * impactPct), 2) : '0';
  const landingRippleOn =
    !isBoardOff && settings.pieceMoveAnimation && (settings.landingRippleEffect ?? true) && impactPct > 0;
  const castleRookOn = !isBoardOff && settings.pieceMoveAnimation && (settings.castleRookAnimation ?? true);
  const promotionFxOn = !isBoardOff && (settings.promotionEffect ?? true);
  const checkmateMotionOn = !isBoardOff && (settings.checkmateAnimation ?? true);
  const captureFxActive =
    !isBoardOff && captureEffect !== 'none' && impactPct > 0 ? captureEffect : 'none';

  const hasExplicitUiLevel = isValidAnimationLevel(settings.uiAnimationLevel);
  const uiAnimationLevel: AnimationLevelId = isBoardOff
    ? hasExplicitUiLevel && settings.uiAnimationLevel !== 'smooth'
      ? settings.uiAnimationLevel!
      : 'off'
    : hasExplicitUiLevel
      ? settings.uiAnimationLevel!
      : settings.animationLevel;

  const uiTransitionStyle: UiTransitionStyleId = isValidUiTransitionStyle(settings.uiTransitionStyle)
    ? settings.uiTransitionStyle
    : 'slide';

  const isUiMasterOff = uiAnimationLevel === 'off' || !settings.uiTransitions;

  const staggerMs = isUiMasterOff ? 0 : clampUiStaggerMs(settings.uiStaggerDelayMs ?? 36);
  const microLiftPx = isUiMasterOff ? 0 : clampUiMicroLiftPx(settings.uiMicroLiftPx ?? 2);
  const pressScale = isUiMasterOff || !(settings.uiHoverMicroMotion ?? true) ? '1' : '0.985';

  const uiPageOn = !isUiMasterOff && (settings.uiPageTransition ?? true);
  const uiStaggerOn = !isUiMasterOff && (settings.uiStaggerAnimation ?? true) && staggerMs > 0;
  const uiModalOn = !isUiMasterOff && (settings.uiModalAnimation ?? true);
  const uiMicroOn = !isUiMasterOff && (settings.uiHoverMicroMotion ?? true);
  const uiThemeOn = !isUiMasterOff && (settings.uiThemeTransition ?? true);

  return {
    cssVars: {
      '--anim-mult': isUiMasterOff ? '0' : String(uiMult),
      '--anim-piece-ms': isBoardOff || !settings.pieceMoveAnimation ? '0ms' : `${pieceMs}ms`,
      '--anim-eval-ms': isBoardOff || !settings.evalBarAnimation ? '0ms' : `${evalMs}ms`,
      '--anim-capture-ms': captureFxActive === 'none' ? '0ms' : `${captureMs}ms`,
      '--anim-ripple-ms': landingRippleOn ? `${rippleMs}ms` : '0ms',
      '--anim-ease': easing,
      '--anim-piece-ease': easing,
      '--anim-piece-lift-scale': liftScale,
      '--anim-piece-lift-shadow': liftActive
        ? 'drop-shadow(0 8px 10px rgba(0, 0, 0, 0.34))'
        : 'none',
      '--anim-arc-lift': `${arcLiftPx}px`,
      '--anim-hop-lift': `${hopLiftPx}px`,
      '--anim-tilt-max': `${tiltDeg}deg`,
      '--anim-impact-scale': impactScale,
      '--anim-impact-opacity': impactOpacity,
      '--anim-trail-opacity': trailOpacity,
      '--anim-stagger-ms': `${staggerMs}ms`,
      '--anim-lift-px': `${-microLiftPx}px`,
      '--anim-press-scale': pressScale,
    },
    dataset: {
      animationLevel: settings.animationLevel,
      pieceAnimType: !isBoardOff && settings.pieceMoveAnimation ? pieceAnimType : 'glide',
      captureEffect: captureFxActive,
      pieceMotion: !isBoardOff && settings.pieceMoveAnimation ? 'on' : 'off',
      pieceLift: liftActive ? 'on' : 'off',
      moveTrail: moveTrailOn ? 'on' : 'off',
      landingRipple: landingRippleOn ? 'on' : 'off',
      castleAnim: castleRookOn ? 'on' : 'off',
      promotionFx: promotionFxOn ? 'on' : 'off',
      checkmateAnim: checkmateMotionOn ? 'on' : 'off',
      badgeMotion: !isBoardOff && settings.badgePopAnimation ? 'on' : 'off',
      highlightMotion: !isBoardOff && settings.boardHighlightsAnimation ? 'on' : 'off',
      evalMotion: !isBoardOff && settings.evalBarAnimation ? 'on' : 'off',
      uiTransitions: !isUiMasterOff ? 'on' : 'off',
      uiAnimationLevel: isUiMasterOff ? 'off' : uiAnimationLevel,
      uiTransitionStyle,
      uiPageMotion: uiPageOn ? 'on' : 'off',
      uiStagger: uiStaggerOn ? 'on' : 'off',
      uiModalMotion: uiModalOn ? 'on' : 'off',
      uiMicroMotion: uiMicroOn ? 'on' : 'off',
      uiThemeMotion: uiThemeOn ? 'on' : 'off',
    },
  };
}
