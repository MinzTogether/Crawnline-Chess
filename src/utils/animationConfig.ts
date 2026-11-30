export type AnimationLevelId = 'off' | 'subtle' | 'smooth' | 'expressive';
export type AnimationEasingId = 'linear' | 'ease-out' | 'smooth' | 'snappy' | 'spring' | 'cinematic';
export type PieceAnimationTypeId = 'glide' | 'arc' | 'snap' | 'slam' | 'hop' | 'warp';
export type CaptureEffectId = 'ring' | 'shatter' | 'knockback' | 'vaporize' | 'none';

export interface AnimationSettings {
  animationLevel: AnimationLevelId;
  pieceAnimationType?: PieceAnimationTypeId;
  captureEffect?: CaptureEffectId;
  pieceSpeedMs: number;
  uiSpeedMultiplier: number;
  pieceArcHeight?: number;
  impactIntensity?: number;
  animationEasing: AnimationEasingId;
  pieceLiftEffect: boolean;
  pieceMoveAnimation: boolean;
  moveTrailEffect?: boolean;
  landingRippleEffect?: boolean;
  castleRookAnimation?: boolean;
  promotionEffect?: boolean;
  checkmateAnimation?: boolean;
  badgePopAnimation: boolean;
  boardHighlightsAnimation: boolean;
  evalBarAnimation: boolean;
  uiTransitions: boolean;
}

export interface FullAnimationSettings {
  animationLevel: AnimationLevelId;
  pieceAnimationType: PieceAnimationTypeId;
  captureEffect: CaptureEffectId;
  pieceSpeedMs: number;
  uiSpeedMultiplier: number;
  pieceArcHeight: number;
  impactIntensity: number;
  animationEasing: AnimationEasingId;
  pieceLiftEffect: boolean;
  pieceMoveAnimation: boolean;
  moveTrailEffect: boolean;
  landingRippleEffect: boolean;
  castleRookAnimation: boolean;
  promotionEffect: boolean;
  checkmateAnimation: boolean;
  badgePopAnimation: boolean;
  boardHighlightsAnimation: boolean;
  evalBarAnimation: boolean;
  uiTransitions: boolean;
}

export const PIECE_SPEED_MIN_MS = 60;
export const PIECE_SPEED_MAX_MS = 400;
export const UI_SPEED_MIN = 0.4;
export const UI_SPEED_MAX = 1.8;
export const PIECE_ARC_HEIGHT_MIN = 0;
export const PIECE_ARC_HEIGHT_MAX = 200;
export const IMPACT_INTENSITY_MIN = 0;
export const IMPACT_INTENSITY_MAX = 150;

export const PIECE_ANIMATION_TYPES: readonly PieceAnimationTypeId[] = [
  'glide',
  'arc',
  'snap',
  'slam',
  'hop',
  'warp',
] as const;

export const CAPTURE_EFFECT_TYPES: readonly CaptureEffectId[] = [
  'ring',
  'shatter',
  'knockback',
  'vaporize',
  'none',
] as const;

export const ANIMATION_EASING_CURVES: Record<AnimationEasingId, string> = {
  linear: 'linear',
  'ease-out': 'cubic-bezier(0.0, 0.0, 0.2, 1)',
  smooth: 'cubic-bezier(0.16, 1, 0.3, 1)',
  snappy: 'cubic-bezier(0.2, 0.9, 0.15, 1)',
  spring: 'cubic-bezier(0.22, 1.32, 0.36, 1)',
  cinematic: 'cubic-bezier(0.65, 0, 0.35, 1)',
};

export const ANIMATION_PRESET_DEFAULTS: Record<
  AnimationLevelId,
  Omit<FullAnimationSettings, 'animationLevel'>
> = {
  off: {
    pieceAnimationType: 'glide',
    captureEffect: 'none',
    pieceSpeedMs: 60,
    uiSpeedMultiplier: 0.4,
    pieceArcHeight: 0,
    impactIntensity: 0,
    animationEasing: 'linear',
    pieceLiftEffect: false,
    pieceMoveAnimation: false,
    moveTrailEffect: false,
    landingRippleEffect: false,
    castleRookAnimation: false,
    promotionEffect: false,
    checkmateAnimation: false,
    badgePopAnimation: false,
    boardHighlightsAnimation: false,
    evalBarAnimation: false,
    uiTransitions: false,
  },
  subtle: {
    pieceAnimationType: 'glide',
    captureEffect: 'ring',
    pieceSpeedMs: 115,
    uiSpeedMultiplier: 0.65,
    pieceArcHeight: 50,
    impactIntensity: 60,
    animationEasing: 'ease-out',
    pieceLiftEffect: false,
    pieceMoveAnimation: true,
    moveTrailEffect: false,
    landingRippleEffect: false,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    uiTransitions: true,
  },
  smooth: {
    pieceAnimationType: 'arc',
    captureEffect: 'ring',
    pieceSpeedMs: 185,
    uiSpeedMultiplier: 1.0,
    pieceArcHeight: 100,
    impactIntensity: 100,
    animationEasing: 'smooth',
    pieceLiftEffect: true,
    pieceMoveAnimation: true,
    moveTrailEffect: true,
    landingRippleEffect: true,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    uiTransitions: true,
  },
  expressive: {
    pieceAnimationType: 'slam',
    captureEffect: 'shatter',
    pieceSpeedMs: 255,
    uiSpeedMultiplier: 1.32,
    pieceArcHeight: 145,
    impactIntensity: 130,
    animationEasing: 'spring',
    pieceLiftEffect: true,
    pieceMoveAnimation: true,
    moveTrailEffect: true,
    landingRippleEffect: true,
    castleRookAnimation: true,
    promotionEffect: true,
    checkmateAnimation: true,
    badgePopAnimation: true,
    boardHighlightsAnimation: true,
    evalBarAnimation: true,
    uiTransitions: true,
  },
};

export function isValidPieceAnimationType(value: unknown): value is PieceAnimationTypeId {
  return typeof value === 'string' && (PIECE_ANIMATION_TYPES as readonly string[]).includes(value);
}

export function isValidCaptureEffect(value: unknown): value is CaptureEffectId {
  return typeof value === 'string' && (CAPTURE_EFFECT_TYPES as readonly string[]).includes(value);
}

export function clampPieceSpeedMs(value: number): number {
  if (!Number.isFinite(value)) return ANIMATION_PRESET_DEFAULTS.smooth.pieceSpeedMs;
  return Math.round(Math.min(PIECE_SPEED_MAX_MS, Math.max(PIECE_SPEED_MIN_MS, value)));
}

export function clampUiSpeedMultiplier(value: number): number {
  if (!Number.isFinite(value)) return ANIMATION_PRESET_DEFAULTS.smooth.uiSpeedMultiplier;
  const clamped = Math.min(UI_SPEED_MAX, Math.max(UI_SPEED_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function clampPieceArcHeight(value: number): number {
  if (!Number.isFinite(value)) return ANIMATION_PRESET_DEFAULTS.smooth.pieceArcHeight;
  return Math.round(Math.min(PIECE_ARC_HEIGHT_MAX, Math.max(PIECE_ARC_HEIGHT_MIN, value)));
}

export function clampImpactIntensity(value: number): number {
  if (!Number.isFinite(value)) return ANIMATION_PRESET_DEFAULTS.smooth.impactIntensity;
  return Math.round(Math.min(IMPACT_INTENSITY_MAX, Math.max(IMPACT_INTENSITY_MIN, value)));
}

export function getAnimationPresetPatch(level: AnimationLevelId): FullAnimationSettings {
  return {
    animationLevel: level,
    ...ANIMATION_PRESET_DEFAULTS[level],
  };
}

export interface ResolvedAnimationTokens {
  cssVars: Record<string, string>;
  dataset: {
    animationLevel: AnimationLevelId;
    pieceAnimType: PieceAnimationTypeId;
    captureEffect: CaptureEffectId;
    pieceMotion: 'on' | 'off';
    moveTrail: 'on' | 'off';
    landingRipple: 'on' | 'off';
    castleAnim: 'on' | 'off';
    promotionFx: 'on' | 'off';
    checkmateAnim: 'on' | 'off';
    badgeMotion: 'on' | 'off';
    highlightMotion: 'on' | 'off';
    evalMotion: 'on' | 'off';
    uiTransitions: 'on' | 'off';
    pieceLift: 'on' | 'off';
  };
}

export function resolveAnimationTokens(settings: AnimationSettings): ResolvedAnimationTokens {
  const isOff = settings.animationLevel === 'off';
  const pieceAnimType: PieceAnimationTypeId = isValidPieceAnimationType(settings.pieceAnimationType)
    ? settings.pieceAnimationType
    : ANIMATION_PRESET_DEFAULTS.smooth.pieceAnimationType;
  const rawCaptureEffect: CaptureEffectId = isValidCaptureEffect(settings.captureEffect)
    ? settings.captureEffect
    : ANIMATION_PRESET_DEFAULTS.smooth.captureEffect;
  const captureEffect: CaptureEffectId = isOff ? 'none' : rawCaptureEffect;

  const pieceMs = isOff ? 0 : clampPieceSpeedMs(settings.pieceSpeedMs);
  const uiMult = isOff ? 0 : clampUiSpeedMultiplier(settings.uiSpeedMultiplier);
  const arcPct = isOff ? 0 : clampPieceArcHeight(settings.pieceArcHeight ?? ANIMATION_PRESET_DEFAULTS.smooth.pieceArcHeight);
  const impactPct = isOff
    ? 0
    : clampImpactIntensity(settings.impactIntensity ?? ANIMATION_PRESET_DEFAULTS.smooth.impactIntensity);

  const easingCurve = ANIMATION_EASING_CURVES[settings.animationEasing] ?? ANIMATION_EASING_CURVES.smooth;
  const springCurve =
    settings.animationEasing === 'linear' || settings.animationEasing === 'ease-out'
      ? easingCurve
      : ANIMATION_EASING_CURVES.spring;
  const evalMs = isOff || !settings.evalBarAnimation ? 0 : Math.round(440 * uiMult);
  const liftActive = !isOff && settings.pieceMoveAnimation && settings.pieceLiftEffect;
  const moveTrailActive =
    !isOff && settings.pieceMoveAnimation && (settings.moveTrailEffect ?? ANIMATION_PRESET_DEFAULTS.smooth.moveTrailEffect);
  const landingRippleActive =
    !isOff &&
    settings.pieceMoveAnimation &&
    (settings.landingRippleEffect ?? ANIMATION_PRESET_DEFAULTS.smooth.landingRippleEffect);
  const castleAnimActive =
    !isOff &&
    settings.pieceMoveAnimation &&
    (settings.castleRookAnimation ?? ANIMATION_PRESET_DEFAULTS.smooth.castleRookAnimation);
  const promotionFxActive =
    !isOff &&
    (settings.promotionEffect ?? ANIMATION_PRESET_DEFAULTS.smooth.promotionEffect);
  const checkmateAnimActive =
    !isOff &&
    (settings.checkmateAnimation ?? ANIMATION_PRESET_DEFAULTS.smooth.checkmateAnimation);

  const arcFactor = arcPct / 100;
  const impactFactor = impactPct / 100;

  // Preserve exact 1.09 lift scale at default 100% arc height when lift is active
  const liftScale = liftActive ? Number((1 + 0.09 * arcFactor).toFixed(3)) : 1;
  const liftShadowBlur = Math.round(6 + 4 * arcFactor);
  const liftShadowY = Math.round(5 + 3 * arcFactor);
  const liftShadowAlpha = Math.min(0.5, Number((0.22 + 0.12 * arcFactor).toFixed(2)));
  const arcLiftPx = liftActive ? -Math.round(18 * arcFactor) : 0;
  const hopLiftPx = liftActive ? -Math.round(28 * arcFactor) : 0;
  const tiltMaxDeg = liftActive ? Number((6.5 * arcFactor).toFixed(2)) : 0;

  const impactScale = Number(Math.max(0.4, impactFactor).toFixed(2));
  const impactOpacity = Number(Math.min(1, 0.88 * impactFactor).toFixed(2));
  const trailOpacity = moveTrailActive ? Number(Math.min(0.85, 0.54 * Math.max(0.35, impactFactor)).toFixed(2)) : 0;
  const captureMs = captureEffect === 'none' || pieceMs === 0 ? 0 : Math.round(Math.max(240, pieceMs * 1.55));
  const rippleMs = !landingRippleActive || pieceMs === 0 ? 0 : Math.round(Math.max(260, pieceMs * 1.7));

  return {
    cssVars: {
      '--anim-mult': String(uiMult),
      '--anim-piece-ms': `${pieceMs}ms`,
      '--anim-eval-ms': `${evalMs}ms`,
      '--anim-ease': easingCurve,
      '--anim-piece-ease': easingCurve,
      '--anim-spring': springCurve,
      '--anim-piece-lift-scale': String(liftScale),
      '--anim-piece-lift-shadow': liftActive
        ? `drop-shadow(0 ${liftShadowY}px ${liftShadowBlur}px rgba(0, 0, 0, ${liftShadowAlpha}))`
        : 'none',
      '--anim-arc-lift': `${arcLiftPx}px`,
      '--anim-hop-lift': `${hopLiftPx}px`,
      '--anim-tilt-max': `${tiltMaxDeg}deg`,
      '--anim-impact-scale': String(impactScale),
      '--anim-impact-opacity': String(impactOpacity),
      '--anim-trail-opacity': String(trailOpacity),
      '--anim-capture-ms': `${captureMs}ms`,
      '--anim-ripple-ms': `${rippleMs}ms`,
    },
    dataset: {
      animationLevel: settings.animationLevel,
      pieceAnimType,
      captureEffect,
      pieceMotion: !isOff && settings.pieceMoveAnimation ? 'on' : 'off',
      moveTrail: moveTrailActive ? 'on' : 'off',
      landingRipple: landingRippleActive ? 'on' : 'off',
      castleAnim: castleAnimActive ? 'on' : 'off',
      promotionFx: promotionFxActive ? 'on' : 'off',
      checkmateAnim: checkmateAnimActive ? 'on' : 'off',
      badgeMotion: !isOff && settings.badgePopAnimation ? 'on' : 'off',
      highlightMotion: !isOff && settings.boardHighlightsAnimation ? 'on' : 'off',
      evalMotion: !isOff && settings.evalBarAnimation ? 'on' : 'off',
      uiTransitions: !isOff && settings.uiTransitions ? 'on' : 'off',
      pieceLift: liftActive ? 'on' : 'off',
    },
  };
}
