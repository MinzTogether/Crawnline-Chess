import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSoundVolume,
  DEFAULT_SOUND_PREFERENCES,
  getSoundChannelForEvent,
  getSoundPackMeta,
  isValidSoundPackId,
  resolveMoveSoundKind,
  shouldPlaySoundEvent,
  SOUND_PACKS,
  type ChessSoundType,
} from './soundConfig';
import { sanitizePreferences } from '../types/preferences';

test('SOUND_PACKS defines six unique acoustic sound themes', () => {
  assert.equal(SOUND_PACKS.length, 6);
  const ids = new Set(SOUND_PACKS.map((p) => p.id));
  assert.equal(ids.size, 6);
  for (const pack of SOUND_PACKS) {
    assert.equal(isValidSoundPackId(pack.id), true);
    assert.equal(getSoundPackMeta(pack.id).id, pack.id);
  }
  assert.equal(isValidSoundPackId('unknown-pack'), false);
});

test('clampSoundVolume clamps bounds and falls back on non-finite values', () => {
  assert.equal(clampSoundVolume(-20), 0);
  assert.equal(clampSoundVolume(150), 100);
  assert.equal(clampSoundVolume(64.6), 65);
  assert.equal(clampSoundVolume(Number.NaN), DEFAULT_SOUND_PREFERENCES.soundVolume);
  assert.equal(clampSoundVolume('loud'), DEFAULT_SOUND_PREFERENCES.soundVolume);
});

test('resolveMoveSoundKind maps move outcomes with proper priority', () => {
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: true,
      isCheckmate: true,
      isCheck: true,
      isPromotion: true,
      isCastle: false,
      isCapture: true,
    }),
    'checkmate'
  );
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: true,
      isCheckmate: false,
      isCheck: false,
      isPromotion: false,
      isCastle: false,
      isCapture: false,
    }),
    'draw'
  );
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: false,
      isCheckmate: false,
      isCheck: true,
      isPromotion: true,
      isCastle: false,
      isCapture: true,
    }),
    'check'
  );
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: false,
      isCheck: false,
      isPromotion: true,
      isCastle: false,
      isCapture: true,
    }),
    'promote'
  );
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: false,
      isCheck: false,
      isPromotion: false,
      isCastle: true,
      isCapture: false,
    }),
    'castle'
  );
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: false,
      isCheck: false,
      isPromotion: false,
      isCastle: false,
      isCapture: true,
    }),
    'capture'
  );
  assert.equal(
    resolveMoveSoundKind({
      gameEnded: false,
      isCheck: false,
      isPromotion: false,
      isCastle: false,
      isCapture: false,
    }),
    'move'
  );
});

test('shouldPlaySoundEvent enforces master mute, volume, and per-channel switches', () => {
  const allEvents: ChessSoundType[] = [
    'matchStart',
    'select',
    'move',
    'capture',
    'castle',
    'check',
    'checkmate',
    'promote',
    'draw',
    'resign',
    'lowTime',
    'timeout',
    'takeback',
    'hint',
    'gameover',
    'illegal',
  ];

  for (const ev of allEvents) {
    assert.equal(shouldPlaySoundEvent(ev, DEFAULT_SOUND_PREFERENCES), true);
    assert.equal(shouldPlaySoundEvent(ev, { ...DEFAULT_SOUND_PREFERENCES, muted: true }), false);
    assert.equal(shouldPlaySoundEvent(ev, { ...DEFAULT_SOUND_PREFERENCES, soundVolume: 0 }), false);
  }

  assert.equal(getSoundChannelForEvent('move'), 'moveCapture');
  assert.equal(getSoundChannelForEvent('check'), 'checkAlerts');
  assert.equal(getSoundChannelForEvent('draw'), 'matchEvents');
  assert.equal(getSoundChannelForEvent('lowTime'), 'clockAlerts');
  assert.equal(getSoundChannelForEvent('select'), 'uiCues');

  assert.equal(
    shouldPlaySoundEvent('move', { ...DEFAULT_SOUND_PREFERENCES, soundMoveCapture: false }),
    false
  );
  assert.equal(
    shouldPlaySoundEvent('check', { ...DEFAULT_SOUND_PREFERENCES, soundMoveCapture: false }),
    true
  );
  assert.equal(
    shouldPlaySoundEvent('check', { ...DEFAULT_SOUND_PREFERENCES, soundCheckAlerts: false }),
    false
  );
  assert.equal(
    shouldPlaySoundEvent('matchStart', { ...DEFAULT_SOUND_PREFERENCES, soundMatchEvents: false }),
    false
  );
  assert.equal(
    shouldPlaySoundEvent('lowTime', { ...DEFAULT_SOUND_PREFERENCES, soundClockAlerts: false }),
    false
  );
  assert.equal(
    shouldPlaySoundEvent('takeback', { ...DEFAULT_SOUND_PREFERENCES, soundUiCues: false }),
    false
  );
});

test('sanitizePreferences persists and validates sound pack, volume, and sound switches', () => {
  const valid = sanitizePreferences({
    soundPack: 'arcade-8bit',
    soundVolume: 65,
    soundMoveCapture: true,
    soundCheckAlerts: false,
    soundMatchEvents: true,
    soundClockAlerts: false,
    soundUiCues: false,
  });

  assert.equal(valid.soundPack, 'arcade-8bit');
  assert.equal(valid.soundVolume, 65);
  assert.equal(valid.soundMoveCapture, true);
  assert.equal(valid.soundCheckAlerts, false);
  assert.equal(valid.soundMatchEvents, true);
  assert.equal(valid.soundClockAlerts, false);
  assert.equal(valid.soundUiCues, false);

  const fallback = sanitizePreferences({
    soundPack: 'invalid-pack',
    soundVolume: 999,
    soundClockAlerts: 'yes',
  });

  assert.equal(fallback.soundPack, DEFAULT_SOUND_PREFERENCES.soundPack);
  assert.equal(fallback.soundVolume, 100);
  assert.equal(fallback.soundClockAlerts, DEFAULT_SOUND_PREFERENCES.soundClockAlerts);
});
