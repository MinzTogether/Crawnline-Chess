import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMATION_EASING_CURVES,
  CAPTURE_EFFECT_TYPES,
  IMPACT_INTENSITY_MAX,
  IMPACT_INTENSITY_MIN,
  PIECE_ANIMATION_TYPES,
  PIECE_ARC_HEIGHT_MAX,
  PIECE_ARC_HEIGHT_MIN,
  PIECE_SPEED_MAX_MS,
  PIECE_SPEED_MIN_MS,
  UI_SPEED_MAX,
  UI_SPEED_MIN,
  clampImpactIntensity,
  clampPieceArcHeight,
  clampPieceSpeedMs,
  clampUiSpeedMultiplier,
  getAnimationPresetPatch,
  isValidCaptureEffect,
  isValidPieceAnimationType,
  resolveAnimationTokens,
} from './animationConfig';

test('clampPieceSpeedMs enforces valid bounds and handles non-finite numbers', () => {
  assert.equal(clampPieceSpeedMs(20), PIECE_SPEED_MIN_MS);
  assert.equal(clampPieceSpeedMs(999), PIECE_SPEED_MAX_MS);
  assert.equal(clampPieceSpeedMs(184.6), 185);
  assert.equal(clampPieceSpeedMs(Number.NaN), 185);
});

test('clampUiSpeedMultiplier enforces valid bounds and rounds to 2 decimals', () => {
  assert.equal(clampUiSpeedMultiplier(0.1), UI_SPEED_MIN);
  assert.equal(clampUiSpeedMultiplier(4.5), UI_SPEED_MAX);
  assert.equal(clampUiSpeedMultiplier(1.256), 1.26);
  assert.equal(clampUiSpeedMultiplier(Number.POSITIVE_INFINITY), 1);
});

test('clampPieceArcHeight and clampImpactIntensity enforce valid bounds', () => {
  assert.equal(clampPieceArcHeight(-20), PIECE_ARC_HEIGHT_MIN);
  assert.equal(clampPieceArcHeight(350), PIECE_ARC_HEIGHT_MAX);
  assert.equal(clampPieceArcHeight(124.7), 125);
  assert.equal(clampPieceArcHeight(Number.NaN), 100);

  assert.equal(clampImpactIntensity(-10), IMPACT_INTENSITY_MIN);
  assert.equal(clampImpactIntensity(500), IMPACT_INTENSITY_MAX);
  assert.equal(clampImpactIntensity(82.4), 82);
  assert.equal(clampImpactIntensity(Number.POSITIVE_INFINITY), 100);
});

test('animation type and capture effect validators recognize every catalog option', () => {
  assert.equal(PIECE_ANIMATION_TYPES.length, 6);
  for (const type of PIECE_ANIMATION_TYPES) {
    assert.equal(isValidPieceAnimationType(type), true);
  }
  assert.equal(isValidPieceAnimationType('teleport-invalid'), false);

  assert.equal(CAPTURE_EFFECT_TYPES.length, 5);
  for (const fx of CAPTURE_EFFECT_TYPES) {
    assert.equal(isValidCaptureEffect(fx), true);
  }
  assert.equal(isValidCaptureEffect('fireball'), false);
});

test('getAnimationPresetPatch returns complete curated defaults for each preset', () => {
  const subtle = getAnimationPresetPatch('subtle');
  assert.equal(subtle.animationLevel, 'subtle');
  assert.equal(subtle.pieceAnimationType, 'glide');
  assert.equal(subtle.captureEffect, 'ring');
  assert.equal(subtle.pieceSpeedMs, 115);
  assert.equal(subtle.animationEasing, 'ease-out');
  assert.equal(subtle.pieceLiftEffect, false);

  const smooth = getAnimationPresetPatch('smooth');
  assert.equal(smooth.pieceAnimationType, 'arc');
  assert.equal(smooth.moveTrailEffect, true);
  assert.equal(smooth.landingRippleEffect, true);
  assert.equal(smooth.castleRookAnimation, true);
  assert.equal(smooth.promotionEffect, true);

  const expressive = getAnimationPresetPatch('expressive');
  assert.equal(expressive.animationLevel, 'expressive');
  assert.equal(expressive.pieceAnimationType, 'slam');
  assert.equal(expressive.captureEffect, 'shatter');
  assert.equal(expressive.animationEasing, 'spring');
  assert.equal(expressive.pieceLiftEffect, true);
  assert.equal(expressive.badgePopAnimation, true);
});

test('resolveAnimationTokens zeroes durations and disables channels when preset is off', () => {
  const tokens = resolveAnimationTokens({
    ...getAnimationPresetPatch('smooth'),
    animationLevel: 'off',
  });

  assert.equal(tokens.cssVars['--anim-mult'], '0');
  assert.equal(tokens.cssVars['--anim-piece-ms'], '0ms');
  assert.equal(tokens.cssVars['--anim-eval-ms'], '0ms');
  assert.equal(tokens.cssVars['--anim-capture-ms'], '0ms');
  assert.equal(tokens.cssVars['--anim-ripple-ms'], '0ms');
  assert.equal(tokens.cssVars['--anim-piece-lift-scale'], '1');
  assert.equal(tokens.cssVars['--anim-arc-lift'], '0px');
  assert.equal(tokens.cssVars['--anim-trail-opacity'], '0');
  assert.equal(tokens.dataset.captureEffect, 'none');
  assert.equal(tokens.dataset.pieceMotion, 'off');
  assert.equal(tokens.dataset.moveTrail, 'off');
  assert.equal(tokens.dataset.landingRipple, 'off');
  assert.equal(tokens.dataset.castleAnim, 'off');
  assert.equal(tokens.dataset.promotionFx, 'off');
  assert.equal(tokens.dataset.checkmateAnim, 'off');
  assert.equal(tokens.dataset.badgeMotion, 'off');
  assert.equal(tokens.dataset.highlightMotion, 'off');
  assert.equal(tokens.dataset.evalMotion, 'off');
  assert.equal(tokens.dataset.uiTransitions, 'off');
  assert.equal(tokens.dataset.pieceLift, 'off');
});

test('resolveAnimationTokens respects fine-grained custom sliders, easing, types, and channel toggles', () => {
  const tokens = resolveAnimationTokens({
    animationLevel: 'smooth',
    pieceAnimationType: 'hop',
    captureEffect: 'knockback',
    pieceSpeedMs: 310,
    uiSpeedMultiplier: 1.5,
    pieceArcHeight: 100,
    impactIntensity: 120,
    animationEasing: 'spring',
    pieceLiftEffect: true,
    pieceMoveAnimation: true,
    moveTrailEffect: true,
    landingRippleEffect: false,
    castleRookAnimation: true,
    promotionEffect: false,
    checkmateAnimation: false,
    badgePopAnimation: false,
    boardHighlightsAnimation: true,
    evalBarAnimation: false,
    uiTransitions: true,
  });

  assert.equal(tokens.cssVars['--anim-piece-ms'], '310ms');
  assert.equal(tokens.cssVars['--anim-mult'], '1.5');
  assert.equal(tokens.cssVars['--anim-eval-ms'], '0ms');
  assert.equal(tokens.cssVars['--anim-piece-ease'], ANIMATION_EASING_CURVES.spring);
  assert.equal(tokens.cssVars['--anim-piece-lift-scale'], '1.09');
  assert.equal(tokens.cssVars['--anim-arc-lift'], '-18px');
  assert.equal(tokens.cssVars['--anim-ripple-ms'], '0ms');
  assert.equal(tokens.dataset.pieceAnimType, 'hop');
  assert.equal(tokens.dataset.captureEffect, 'knockback');
  assert.equal(tokens.dataset.pieceMotion, 'on');
  assert.equal(tokens.dataset.moveTrail, 'on');
  assert.equal(tokens.dataset.landingRipple, 'off');
  assert.equal(tokens.dataset.castleAnim, 'on');
  assert.equal(tokens.dataset.promotionFx, 'off');
  assert.equal(tokens.dataset.checkmateAnim, 'off');
  assert.equal(tokens.dataset.badgeMotion, 'off');
  assert.equal(tokens.dataset.highlightMotion, 'on');
  assert.equal(tokens.dataset.evalMotion, 'off');
  assert.equal(tokens.dataset.pieceLift, 'on');
});

test('resolveAnimationTokens scales arc lift and tilt smoothly with pieceArcHeight slider', () => {
  const lowArc = resolveAnimationTokens({
    ...getAnimationPresetPatch('smooth'),
    pieceArcHeight: 0,
  });
  const highArc = resolveAnimationTokens({
    ...getAnimationPresetPatch('smooth'),
    pieceArcHeight: 200,
  });

  assert.equal(lowArc.cssVars['--anim-piece-lift-scale'], '1');
  assert.equal(lowArc.cssVars['--anim-arc-lift'], '0px');
  assert.equal(lowArc.cssVars['--anim-tilt-max'], '0deg');

  assert.equal(highArc.cssVars['--anim-piece-lift-scale'], '1.18');
  assert.equal(highArc.cssVars['--anim-arc-lift'], '-36px');
  assert.equal(highArc.cssVars['--anim-tilt-max'], '13deg');
});

test('UI animation presets, transition styles, and granular UI channel tokens resolve independently', () => {
  const customUi = resolveAnimationTokens({
    ...getAnimationPresetPatch('smooth'),
    uiAnimationLevel: 'expressive',
    uiTransitionStyle: 'pop',
    uiSpeedMultiplier: 1.35,
    uiStaggerDelayMs: 52,
    uiMicroLiftPx: 4,
    uiPageTransition: true,
    uiStaggerAnimation: true,
    uiModalAnimation: false,
    uiHoverMicroMotion: true,
    uiThemeTransition: false,
  });

  assert.equal(customUi.cssVars['--anim-mult'], '1.35');
  assert.equal(customUi.cssVars['--anim-stagger-ms'], '52ms');
  assert.equal(customUi.cssVars['--anim-lift-px'], '-4px');
  assert.equal(customUi.cssVars['--anim-press-scale'], '0.985');
  assert.equal(customUi.dataset.uiAnimationLevel, 'expressive');
  assert.equal(customUi.dataset.uiTransitionStyle, 'pop');
  assert.equal(customUi.dataset.uiPageMotion, 'on');
  assert.equal(customUi.dataset.uiStagger, 'on');
  assert.equal(customUi.dataset.uiModalMotion, 'off');
  assert.equal(customUi.dataset.uiMicroMotion, 'on');
  assert.equal(customUi.dataset.uiThemeMotion, 'off');

  const uiDisabled = resolveAnimationTokens({
    ...getAnimationPresetPatch('smooth'),
    uiAnimationLevel: 'off',
  });

  assert.equal(uiDisabled.cssVars['--anim-mult'], '0');
  assert.equal(uiDisabled.cssVars['--anim-stagger-ms'], '0ms');
  assert.equal(uiDisabled.cssVars['--anim-lift-px'], '0px');
  assert.equal(uiDisabled.cssVars['--anim-press-scale'], '1');
  assert.equal(uiDisabled.dataset.uiTransitions, 'off');
  assert.equal(uiDisabled.dataset.uiPageMotion, 'off');
  assert.equal(uiDisabled.dataset.uiStagger, 'off');
  assert.equal(uiDisabled.dataset.uiModalMotion, 'off');
  assert.equal(uiDisabled.dataset.uiMicroMotion, 'off');
  assert.equal(uiDisabled.dataset.uiThemeMotion, 'off');
  assert.equal(uiDisabled.dataset.pieceMotion, 'on');
});

