import {
  clampSoundVolume,
  DEFAULT_SOUND_PREFERENCES,
  isValidSoundPackId,
  shouldPlaySoundEvent,
  type ChessSoundType,
  type SoundPackId,
  type SoundPreferencesSnapshot,
} from './soundConfig';

export type { ChessSoundType, SoundPackId, SoundPreferencesSnapshot };

let audioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

interface WindowWithWebkitAudioContext extends Window {
  webkitAudioContext?: typeof AudioContext;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as WindowWithWebkitAudioContext).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

interface ToneSpec {
  type?: OscillatorType;
  freqStart: number;
  freqEnd: number;
  duration: number;
  gainPeak: number;
  delay?: number;
  attack?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterQ?: number;
}

function playTone(ctx: AudioContext, volumeScale: number, spec: ToneSpec) {
  const scaledGain = spec.gainPeak * volumeScale;
  if (scaledGain <= 0.0002) return;

  const now = ctx.currentTime + (spec.delay ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = spec.filterType ? ctx.createBiquadFilter() : null;

  osc.type = spec.type ?? 'triangle';
  osc.frequency.setValueAtTime(Math.max(30, spec.freqStart), now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, spec.freqEnd), now + spec.duration);

  const attack = Math.min(spec.attack ?? 0.008, spec.duration * 0.4);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(scaledGain, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.duration);

  if (filter) {
    filter.type = spec.filterType!;
    filter.frequency.setValueAtTime(spec.filterFreq ?? 1200, now);
    if (spec.filterQ !== undefined) {
      filter.Q.setValueAtTime(spec.filterQ, now);
    }
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);

  osc.onended = () => {
    try {
      osc.disconnect();
      filter?.disconnect();
      gain.disconnect();
    } catch {
    }
  };

  osc.start(now);
  osc.stop(now + spec.duration + 0.015);
}

interface NoiseSpec {
  duration: number;
  gainPeak: number;
  delay?: number;
  filterType?: BiquadFilterType;
  filterFreq: number;
  filterQ?: number;
}

function playNoise(ctx: AudioContext, volumeScale: number, spec: NoiseSpec) {
  const scaledGain = spec.gainPeak * volumeScale;
  if (scaledGain <= 0.0002) return;

  const now = ctx.currentTime + (spec.delay ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = spec.filterType ?? 'bandpass';
  filter.frequency.setValueAtTime(spec.filterFreq, now);
  filter.Q.setValueAtTime(spec.filterQ ?? 1.8, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(scaledGain, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.onended = () => {
    try {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    } catch {
    }
  };

  src.start(now);
  src.stop(now + spec.duration + 0.015);
}

function playClassicWood(ctx: AudioContext, type: ChessSoundType, v: number) {
  const jitter = Math.random() * 20;
  switch (type) {
    case 'matchStart':
      playTone(ctx, v, { type: 'triangle', freqStart: 392, freqEnd: 392, duration: 0.14, gainPeak: 0.14, filterType: 'lowpass', filterFreq: 1400 });
      playTone(ctx, v, { type: 'triangle', freqStart: 523.25, freqEnd: 523.25, duration: 0.18, gainPeak: 0.16, delay: 0.09, filterType: 'lowpass', filterFreq: 1600 });
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 659.25, duration: 0.24, gainPeak: 0.14, delay: 0.18 });
      break;
    case 'select':
      playTone(ctx, v, { type: 'triangle', freqStart: 420 + jitter, freqEnd: 240, duration: 0.032, gainPeak: 0.09, filterType: 'lowpass', filterFreq: 1100 });
      break;
    case 'move':
      playTone(ctx, v, { type: 'triangle', freqStart: 260 + jitter, freqEnd: 95, duration: 0.075, gainPeak: 0.24, filterType: 'lowpass', filterFreq: 900 });
      playNoise(ctx, v, { duration: 0.028, gainPeak: 0.09, filterFreq: 680, filterQ: 1.4 });
      break;
    case 'capture':
      playTone(ctx, v, { type: 'triangle', freqStart: 410 + jitter, freqEnd: 105, duration: 0.095, gainPeak: 0.3, filterType: 'lowpass', filterFreq: 1100 });
      playTone(ctx, v, { type: 'triangle', freqStart: 190, freqEnd: 68, duration: 0.07, gainPeak: 0.19, delay: 0.018, filterType: 'lowpass', filterFreq: 750 });
      playNoise(ctx, v, { duration: 0.05, gainPeak: 0.18, filterFreq: 950, filterQ: 1.2 });
      break;
    case 'castle':
      playTone(ctx, v, { type: 'triangle', freqStart: 250, freqEnd: 95, duration: 0.07, gainPeak: 0.22, filterType: 'lowpass', filterFreq: 900 });
      playNoise(ctx, v, { duration: 0.025, gainPeak: 0.08, filterFreq: 680 });
      playTone(ctx, v, { type: 'triangle', freqStart: 295, freqEnd: 105, duration: 0.075, gainPeak: 0.25, delay: 0.085, filterType: 'lowpass', filterFreq: 950 });
      playNoise(ctx, v, { duration: 0.03, gainPeak: 0.1, delay: 0.085, filterFreq: 780 });
      break;
    case 'check':
      playTone(ctx, v, { type: 'sine', freqStart: 660, freqEnd: 440, duration: 0.15, gainPeak: 0.2 });
      playTone(ctx, v, { type: 'triangle', freqStart: 310, freqEnd: 100, duration: 0.07, gainPeak: 0.2, filterType: 'lowpass', filterFreq: 900 });
      break;
    case 'promote':
      playTone(ctx, v, { type: 'triangle', freqStart: 440, freqEnd: 523.25, duration: 0.09, gainPeak: 0.18, filterType: 'lowpass', filterFreq: 1800 });
      playTone(ctx, v, { type: 'triangle', freqStart: 587.33, freqEnd: 659.25, duration: 0.12, gainPeak: 0.19, delay: 0.075, filterType: 'lowpass', filterFreq: 2100 });
      playTone(ctx, v, { type: 'sine', freqStart: 783.99, freqEnd: 880, duration: 0.18, gainPeak: 0.17, delay: 0.15 });
      break;
    case 'checkmate':
      playTone(ctx, v, { type: 'triangle', freqStart: 460, freqEnd: 88, duration: 0.11, gainPeak: 0.32, filterType: 'lowpass', filterFreq: 950 });
      playNoise(ctx, v, { duration: 0.06, gainPeak: 0.18, filterFreq: 760 });
      playTone(ctx, v, { type: 'triangle', freqStart: 185, freqEnd: 62, duration: 0.13, gainPeak: 0.22, delay: 0.16, filterType: 'lowpass', filterFreq: 700 });
      playTone(ctx, v, { type: 'triangle', freqStart: 392, freqEnd: 390, duration: 0.28, gainPeak: 0.14, delay: 0.12, filterType: 'lowpass', filterFreq: 1400 });
      playTone(ctx, v, { type: 'triangle', freqStart: 493.88, freqEnd: 492, duration: 0.32, gainPeak: 0.14, delay: 0.2, filterType: 'lowpass', filterFreq: 1500 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 585, duration: 0.44, gainPeak: 0.18, delay: 0.28 });
      break;
    case 'draw':
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 440, duration: 0.18, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 392, duration: 0.28, gainPeak: 0.14, delay: 0.14 });
      break;
    case 'resign':
      playTone(ctx, v, { type: 'triangle', freqStart: 349.23, freqEnd: 330, duration: 0.18, gainPeak: 0.15, filterType: 'lowpass', filterFreq: 1100 });
      playTone(ctx, v, { type: 'triangle', freqStart: 261.63, freqEnd: 220, duration: 0.32, gainPeak: 0.16, delay: 0.15, filterType: 'lowpass', filterFreq: 900 });
      break;
    case 'lowTime':
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 740, duration: 0.055, gainPeak: 0.12 });
      playNoise(ctx, v, { duration: 0.018, gainPeak: 0.06, filterFreq: 2400, filterQ: 3 });
      break;
    case 'timeout':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 420, freqEnd: 310, duration: 0.16, gainPeak: 0.14, filterType: 'lowpass', filterFreq: 1200 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 340, freqEnd: 220, duration: 0.28, gainPeak: 0.15, delay: 0.17, filterType: 'lowpass', filterFreq: 1000 });
      break;
    case 'takeback':
      playTone(ctx, v, { type: 'triangle', freqStart: 320, freqEnd: 210, duration: 0.06, gainPeak: 0.14, filterType: 'lowpass', filterFreq: 1000 });
      playTone(ctx, v, { type: 'triangle', freqStart: 240, freqEnd: 150, duration: 0.065, gainPeak: 0.13, delay: 0.055, filterType: 'lowpass', filterFreq: 900 });
      break;
    case 'hint':
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.09, gainPeak: 0.12 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.16, gainPeak: 0.13, delay: 0.07 });
      break;
    case 'gameover':
      playTone(ctx, v, { type: 'triangle', freqStart: 330, freqEnd: 328, duration: 0.24, gainPeak: 0.14, filterType: 'lowpass', filterFreq: 1200 });
      playTone(ctx, v, { type: 'triangle', freqStart: 440, freqEnd: 438, duration: 0.28, gainPeak: 0.14, delay: 0.09, filterType: 'lowpass', filterFreq: 1400 });
      playTone(ctx, v, { type: 'sine', freqStart: 554.37, freqEnd: 550, duration: 0.34, gainPeak: 0.16, delay: 0.18 });
      break;
    case 'illegal':
      playTone(ctx, v, { type: 'triangle', freqStart: 145, freqEnd: 92, duration: 0.085, gainPeak: 0.16, filterType: 'lowpass', filterFreq: 550 });
      break;
  }
}

function playMarbleHall(ctx: AudioContext, type: ChessSoundType, v: number) {
  const jitter = Math.random() * 45;
  switch (type) {
    case 'matchStart':
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 523.25, duration: 0.24, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 783.99, freqEnd: 783.99, duration: 0.3, gainPeak: 0.14, delay: 0.1 });
      playTone(ctx, v, { type: 'sine', freqStart: 1046.5, freqEnd: 1046.5, duration: 0.36, gainPeak: 0.11, delay: 0.19 });
      break;
    case 'select':
      playTone(ctx, v, { type: 'sine', freqStart: 1320 + jitter, freqEnd: 980, duration: 0.03, gainPeak: 0.07 });
      playNoise(ctx, v, { duration: 0.015, gainPeak: 0.05, filterFreq: 2800, filterQ: 4 });
      break;
    case 'move':
      playTone(ctx, v, { type: 'sine', freqStart: 980 + jitter, freqEnd: 420, duration: 0.065, gainPeak: 0.18 });
      playTone(ctx, v, { type: 'triangle', freqStart: 1850 + jitter, freqEnd: 1200, duration: 0.04, gainPeak: 0.09, filterType: 'bandpass', filterFreq: 1900, filterQ: 5 });
      playNoise(ctx, v, { duration: 0.025, gainPeak: 0.13, filterFreq: 2400, filterQ: 3.2 });
      break;
    case 'capture':
      playTone(ctx, v, { type: 'sine', freqStart: 1180 + jitter, freqEnd: 310, duration: 0.09, gainPeak: 0.22 });
      playTone(ctx, v, { type: 'triangle', freqStart: 2300, freqEnd: 1100, duration: 0.055, gainPeak: 0.13, filterType: 'bandpass', filterFreq: 2300, filterQ: 4 });
      playNoise(ctx, v, { duration: 0.05, gainPeak: 0.22, filterFreq: 2600, filterQ: 2.2 });
      break;
    case 'castle':
      playTone(ctx, v, { type: 'sine', freqStart: 920, freqEnd: 410, duration: 0.06, gainPeak: 0.17 });
      playNoise(ctx, v, { duration: 0.022, gainPeak: 0.11, filterFreq: 2400, filterQ: 3 });
      playTone(ctx, v, { type: 'sine', freqStart: 1080, freqEnd: 480, duration: 0.065, gainPeak: 0.19, delay: 0.09 });
      playNoise(ctx, v, { duration: 0.026, gainPeak: 0.13, delay: 0.09, filterFreq: 2700, filterQ: 3 });
      break;
    case 'check':
      playTone(ctx, v, { type: 'sine', freqStart: 1046.5, freqEnd: 783.99, duration: 0.22, gainPeak: 0.18 });
      playTone(ctx, v, { type: 'sine', freqStart: 1567.98, freqEnd: 1174.66, duration: 0.18, gainPeak: 0.08 });
      playNoise(ctx, v, { duration: 0.03, gainPeak: 0.14, filterFreq: 2800, filterQ: 3 });
      break;
    case 'promote':
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 659.25, duration: 0.14, gainPeak: 0.15 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.18, gainPeak: 0.15, delay: 0.08 });
      playTone(ctx, v, { type: 'sine', freqStart: 1318.5, freqEnd: 1318.5, duration: 0.28, gainPeak: 0.14, delay: 0.16 });
      break;
    case 'checkmate':
      playNoise(ctx, v, { duration: 0.06, gainPeak: 0.2, filterFreq: 2200, filterQ: 2 });
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 523.25, duration: 0.45, gainPeak: 0.16, delay: 0.06 });
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 659.25, duration: 0.45, gainPeak: 0.14, delay: 0.15 });
      playTone(ctx, v, { type: 'sine', freqStart: 783.99, freqEnd: 783.99, duration: 0.5, gainPeak: 0.15, delay: 0.24 });
      playTone(ctx, v, { type: 'sine', freqStart: 1046.5, freqEnd: 1046.5, duration: 0.55, gainPeak: 0.12, delay: 0.32 });
      break;
    case 'draw':
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.24, gainPeak: 0.13 });
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 523.25, duration: 0.34, gainPeak: 0.13, delay: 0.16 });
      break;
    case 'resign':
      playTone(ctx, v, { type: 'sine', freqStart: 493.88, freqEnd: 440, duration: 0.22, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 329.63, duration: 0.36, gainPeak: 0.14, delay: 0.18 });
      break;
    case 'lowTime':
      playTone(ctx, v, { type: 'sine', freqStart: 1396.91, freqEnd: 1174.66, duration: 0.06, gainPeak: 0.11 });
      break;
    case 'timeout':
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 440, duration: 0.2, gainPeak: 0.16 });
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 293.66, duration: 0.3, gainPeak: 0.16, delay: 0.18 });
      break;
    case 'takeback':
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 587.33, duration: 0.075, gainPeak: 0.12 });
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 440, duration: 0.09, gainPeak: 0.11, delay: 0.06 });
      break;
    case 'hint':
      playTone(ctx, v, { type: 'sine', freqStart: 987.77, freqEnd: 987.77, duration: 0.1, gainPeak: 0.1 });
      playTone(ctx, v, { type: 'sine', freqStart: 1318.51, freqEnd: 1318.51, duration: 0.22, gainPeak: 0.11, delay: 0.08 });
      break;
    case 'gameover':
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 523.25, duration: 0.28, gainPeak: 0.13 });
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 659.25, duration: 0.36, gainPeak: 0.14, delay: 0.14 });
      break;
    case 'illegal':
      playTone(ctx, v, { type: 'triangle', freqStart: 240, freqEnd: 150, duration: 0.09, gainPeak: 0.14, filterType: 'lowpass', filterFreq: 700 });
      break;
  }
}

function playArcade8Bit(ctx: AudioContext, type: ChessSoundType, v: number) {
  switch (type) {
    case 'matchStart':
      playTone(ctx, v, { type: 'square', freqStart: 261.63, freqEnd: 261.63, duration: 0.075, gainPeak: 0.1, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 329.63, freqEnd: 329.63, duration: 0.075, gainPeak: 0.1, delay: 0.075, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 392, freqEnd: 392, duration: 0.075, gainPeak: 0.1, delay: 0.15, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 523.25, freqEnd: 523.25, duration: 0.18, gainPeak: 0.12, delay: 0.225, attack: 0.002 });
      break;
    case 'select':
      playTone(ctx, v, { type: 'square', freqStart: 660, freqEnd: 880, duration: 0.035, gainPeak: 0.07, attack: 0.002 });
      break;
    case 'move':
      playTone(ctx, v, { type: 'square', freqStart: 330, freqEnd: 220, duration: 0.055, gainPeak: 0.11, attack: 0.002, filterType: 'lowpass', filterFreq: 2400 });
      break;
    case 'capture':
      playTone(ctx, v, { type: 'square', freqStart: 520, freqEnd: 140, duration: 0.09, gainPeak: 0.14, attack: 0.002 });
      playNoise(ctx, v, { duration: 0.06, gainPeak: 0.12, filterFreq: 1500, filterQ: 0.9 });
      break;
    case 'castle':
      playTone(ctx, v, { type: 'square', freqStart: 330, freqEnd: 330, duration: 0.055, gainPeak: 0.11, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 440, freqEnd: 440, duration: 0.065, gainPeak: 0.12, delay: 0.075, attack: 0.002 });
      break;
    case 'check':
      playTone(ctx, v, { type: 'square', freqStart: 880, freqEnd: 880, duration: 0.065, gainPeak: 0.12, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 659.25, freqEnd: 659.25, duration: 0.1, gainPeak: 0.12, delay: 0.075, attack: 0.002 });
      break;
    case 'promote':
      playTone(ctx, v, { type: 'square', freqStart: 392, freqEnd: 392, duration: 0.06, gainPeak: 0.11, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 523.25, freqEnd: 523.25, duration: 0.06, gainPeak: 0.11, delay: 0.06, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 659.25, freqEnd: 659.25, duration: 0.06, gainPeak: 0.11, delay: 0.12, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 783.99, freqEnd: 783.99, duration: 0.16, gainPeak: 0.13, delay: 0.18, attack: 0.002 });
      break;
    case 'checkmate':
      playTone(ctx, v, { type: 'square', freqStart: 523.25, freqEnd: 523.25, duration: 0.09, gainPeak: 0.13, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 659.25, freqEnd: 659.25, duration: 0.09, gainPeak: 0.13, delay: 0.09, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 783.99, freqEnd: 783.99, duration: 0.09, gainPeak: 0.13, delay: 0.18, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 1046.5, freqEnd: 1046.5, duration: 0.34, gainPeak: 0.14, delay: 0.27, attack: 0.002 });
      playTone(ctx, v, { type: 'triangle', freqStart: 261.63, freqEnd: 130.81, duration: 0.34, gainPeak: 0.18, delay: 0.27 });
      break;
    case 'draw':
      playTone(ctx, v, { type: 'square', freqStart: 440, freqEnd: 440, duration: 0.1, gainPeak: 0.1, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 392, freqEnd: 392, duration: 0.18, gainPeak: 0.1, delay: 0.11, attack: 0.002 });
      break;
    case 'resign':
      playTone(ctx, v, { type: 'square', freqStart: 392, freqEnd: 392, duration: 0.09, gainPeak: 0.1, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 311.13, freqEnd: 311.13, duration: 0.09, gainPeak: 0.1, delay: 0.095, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 261.63, freqEnd: 196, duration: 0.22, gainPeak: 0.11, delay: 0.19, attack: 0.002 });
      break;
    case 'lowTime':
      playTone(ctx, v, { type: 'square', freqStart: 987.77, freqEnd: 987.77, duration: 0.04, gainPeak: 0.09, attack: 0.002 });
      break;
    case 'timeout':
      playTone(ctx, v, { type: 'square', freqStart: 440, freqEnd: 220, duration: 0.14, gainPeak: 0.13, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 330, freqEnd: 146.83, duration: 0.24, gainPeak: 0.13, delay: 0.15, attack: 0.002 });
      break;
    case 'takeback':
      playTone(ctx, v, { type: 'square', freqStart: 523.25, freqEnd: 349.23, duration: 0.06, gainPeak: 0.1, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 392, freqEnd: 261.63, duration: 0.07, gainPeak: 0.1, delay: 0.055, attack: 0.002 });
      break;
    case 'hint':
      playTone(ctx, v, { type: 'square', freqStart: 783.99, freqEnd: 783.99, duration: 0.05, gainPeak: 0.09, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 1046.5, freqEnd: 1046.5, duration: 0.1, gainPeak: 0.1, delay: 0.055, attack: 0.002 });
      break;
    case 'gameover':
      playTone(ctx, v, { type: 'square', freqStart: 440, freqEnd: 440, duration: 0.1, gainPeak: 0.1, attack: 0.002 });
      playTone(ctx, v, { type: 'square', freqStart: 523.25, freqEnd: 523.25, duration: 0.18, gainPeak: 0.11, delay: 0.11, attack: 0.002 });
      break;
    case 'illegal':
      playTone(ctx, v, { type: 'square', freqStart: 165, freqEnd: 110, duration: 0.09, gainPeak: 0.12, attack: 0.002 });
      break;
  }
}

function playZenBamboo(ctx: AudioContext, type: ChessSoundType, v: number) {
  const jitter = Math.random() * 18;
  switch (type) {
    case 'matchStart':
      playTone(ctx, v, { type: 'sine', freqStart: 293.66, freqEnd: 293.66, duration: 0.28, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 440, duration: 0.34, gainPeak: 0.13, delay: 0.12 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.42, gainPeak: 0.12, delay: 0.24 });
      break;
    case 'select':
      playTone(ctx, v, { type: 'sine', freqStart: 540 + jitter, freqEnd: 490, duration: 0.04, gainPeak: 0.07 });
      break;
    case 'move':
      playTone(ctx, v, { type: 'sine', freqStart: 420 + jitter, freqEnd: 290, duration: 0.085, gainPeak: 0.2 });
      playTone(ctx, v, { type: 'triangle', freqStart: 860 + jitter, freqEnd: 620, duration: 0.04, gainPeak: 0.07, filterType: 'bandpass', filterFreq: 950, filterQ: 4 });
      break;
    case 'capture':
      playTone(ctx, v, { type: 'sine', freqStart: 520 + jitter, freqEnd: 220, duration: 0.11, gainPeak: 0.24 });
      playTone(ctx, v, { type: 'sine', freqStart: 310, freqEnd: 170, duration: 0.08, gainPeak: 0.15, delay: 0.025 });
      playNoise(ctx, v, { duration: 0.035, gainPeak: 0.1, filterFreq: 1200, filterQ: 2.5 });
      break;
    case 'castle':
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 293.66, duration: 0.08, gainPeak: 0.18 });
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 329.63, duration: 0.09, gainPeak: 0.2, delay: 0.095 });
      break;
    case 'check':
      playTone(ctx, v, { type: 'sine', freqStart: 783.99, freqEnd: 780, duration: 0.26, gainPeak: 0.16 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 585, duration: 0.22, gainPeak: 0.11, delay: 0.05 });
      break;
    case 'promote':
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 440, duration: 0.16, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.2, gainPeak: 0.14, delay: 0.09 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.3, gainPeak: 0.13, delay: 0.18 });
      break;
    case 'checkmate':
      playTone(ctx, v, { type: 'sine', freqStart: 293.66, freqEnd: 293.66, duration: 0.52, gainPeak: 0.16 });
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 440, duration: 0.5, gainPeak: 0.14, delay: 0.12 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.55, gainPeak: 0.14, delay: 0.24 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.6, gainPeak: 0.11, delay: 0.34 });
      break;
    case 'draw':
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 440, duration: 0.28, gainPeak: 0.13 });
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 392, duration: 0.36, gainPeak: 0.12, delay: 0.16 });
      break;
    case 'resign':
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 329.63, duration: 0.25, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 293.66, freqEnd: 220, duration: 0.38, gainPeak: 0.14, delay: 0.18 });
      break;
    case 'lowTime':
      playTone(ctx, v, { type: 'sine', freqStart: 698.46, freqEnd: 659.25, duration: 0.065, gainPeak: 0.1 });
      break;
    case 'timeout':
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 329.63, duration: 0.22, gainPeak: 0.15 });
      playTone(ctx, v, { type: 'sine', freqStart: 329.63, freqEnd: 220, duration: 0.32, gainPeak: 0.15, delay: 0.2 });
      break;
    case 'takeback':
      playTone(ctx, v, { type: 'sine', freqStart: 493.88, freqEnd: 392, duration: 0.09, gainPeak: 0.11 });
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 293.66, duration: 0.11, gainPeak: 0.1, delay: 0.07 });
      break;
    case 'hint':
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 659.25, duration: 0.14, gainPeak: 0.1 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.22, gainPeak: 0.11, delay: 0.09 });
      break;
    case 'gameover':
      playTone(ctx, v, { type: 'sine', freqStart: 392, freqEnd: 392, duration: 0.3, gainPeak: 0.13 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.4, gainPeak: 0.13, delay: 0.16 });
      break;
    case 'illegal':
      playTone(ctx, v, { type: 'sine', freqStart: 196, freqEnd: 146.83, duration: 0.1, gainPeak: 0.13 });
      break;
  }
}

function playCyberSynth(ctx: AudioContext, type: ChessSoundType, v: number) {
  switch (type) {
    case 'matchStart':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 220, freqEnd: 440, duration: 0.14, gainPeak: 0.11, filterType: 'lowpass', filterFreq: 1600 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 440, freqEnd: 659.25, duration: 0.18, gainPeak: 0.11, delay: 0.1, filterType: 'lowpass', filterFreq: 2200 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.22, gainPeak: 0.1, delay: 0.2 });
      break;
    case 'select':
      playTone(ctx, v, { type: 'sine', freqStart: 720, freqEnd: 960, duration: 0.04, gainPeak: 0.08 });
      break;
    case 'move':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 360, freqEnd: 160, duration: 0.07, gainPeak: 0.13, filterType: 'lowpass', filterFreq: 1200 });
      playTone(ctx, v, { type: 'sine', freqStart: 640, freqEnd: 320, duration: 0.05, gainPeak: 0.08 });
      break;
    case 'capture':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 620, freqEnd: 95, duration: 0.11, gainPeak: 0.18, filterType: 'lowpass', filterFreq: 1800 });
      playNoise(ctx, v, { duration: 0.055, gainPeak: 0.14, filterFreq: 2100, filterQ: 1.4 });
      break;
    case 'castle':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 280, freqEnd: 420, duration: 0.07, gainPeak: 0.12, filterType: 'lowpass', filterFreq: 1400 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 420, freqEnd: 560, duration: 0.08, gainPeak: 0.13, delay: 0.08, filterType: 'lowpass', filterFreq: 1700 });
      break;
    case 'check':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 920, freqEnd: 520, duration: 0.13, gainPeak: 0.14, filterType: 'bandpass', filterFreq: 1400, filterQ: 2 });
      playTone(ctx, v, { type: 'sine', freqStart: 1240, freqEnd: 740, duration: 0.11, gainPeak: 0.1, delay: 0.04 });
      break;
    case 'promote':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 330, freqEnd: 660, duration: 0.12, gainPeak: 0.12, filterType: 'lowpass', filterFreq: 1800 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 495, freqEnd: 990, duration: 0.18, gainPeak: 0.13, delay: 0.09, filterType: 'lowpass', filterFreq: 2400 });
      break;
    case 'checkmate':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 220, freqEnd: 110, duration: 0.3, gainPeak: 0.18, filterType: 'lowpass', filterFreq: 900 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 440, freqEnd: 440, duration: 0.36, gainPeak: 0.12, delay: 0.12, filterType: 'lowpass', filterFreq: 1800 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 554.37, freqEnd: 554.37, duration: 0.4, gainPeak: 0.12, delay: 0.2, filterType: 'lowpass', filterFreq: 2000 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.48, gainPeak: 0.14, delay: 0.28 });
      break;
    case 'draw':
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 466.16, duration: 0.2, gainPeak: 0.13 });
      playTone(ctx, v, { type: 'sine', freqStart: 466.16, freqEnd: 440, duration: 0.28, gainPeak: 0.12, delay: 0.16 });
      break;
    case 'resign':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 392, freqEnd: 246.94, duration: 0.22, gainPeak: 0.13, filterType: 'lowpass', filterFreq: 1100 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 246.94, freqEnd: 146.83, duration: 0.32, gainPeak: 0.14, delay: 0.18, filterType: 'lowpass', filterFreq: 850 });
      break;
    case 'lowTime':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 1100, freqEnd: 880, duration: 0.045, gainPeak: 0.1, filterType: 'bandpass', filterFreq: 1600, filterQ: 2.5 });
      break;
    case 'timeout':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 580, freqEnd: 260, duration: 0.16, gainPeak: 0.15, filterType: 'lowpass', filterFreq: 1500 });
      playTone(ctx, v, { type: 'sawtooth', freqStart: 420, freqEnd: 160, duration: 0.28, gainPeak: 0.16, delay: 0.17, filterType: 'lowpass', filterFreq: 1200 });
      break;
    case 'takeback':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 560, freqEnd: 260, duration: 0.08, gainPeak: 0.11, filterType: 'lowpass', filterFreq: 1400 });
      break;
    case 'hint':
      playTone(ctx, v, { type: 'sine', freqStart: 660, freqEnd: 990, duration: 0.11, gainPeak: 0.11 });
      playTone(ctx, v, { type: 'sine', freqStart: 990, freqEnd: 1320, duration: 0.14, gainPeak: 0.1, delay: 0.07 });
      break;
    case 'gameover':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 330, freqEnd: 440, duration: 0.24, gainPeak: 0.12, filterType: 'lowpass', filterFreq: 1500 });
      playTone(ctx, v, { type: 'sine', freqStart: 554.37, freqEnd: 659.25, duration: 0.3, gainPeak: 0.13, delay: 0.15 });
      break;
    case 'illegal':
      playTone(ctx, v, { type: 'sawtooth', freqStart: 180, freqEnd: 110, duration: 0.09, gainPeak: 0.13, filterType: 'lowpass', filterFreq: 650 });
      break;
  }
}

function playMechanicalClick(ctx: AudioContext, type: ChessSoundType, v: number) {
  const jitter = Math.random() * 60;
  switch (type) {
    case 'matchStart':
      playNoise(ctx, v, { duration: 0.02, gainPeak: 0.14, filterFreq: 3200, filterQ: 2.5 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.12, gainPeak: 0.12, delay: 0.05 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.18, gainPeak: 0.13, delay: 0.14 });
      break;
    case 'select':
      playNoise(ctx, v, { duration: 0.012, gainPeak: 0.1, filterFreq: 4200, filterQ: 3 });
      playTone(ctx, v, { type: 'triangle', freqStart: 1600 + jitter, freqEnd: 900, duration: 0.018, gainPeak: 0.07 });
      break;
    case 'move':
      playNoise(ctx, v, { duration: 0.018, gainPeak: 0.18, filterFreq: 3400 + jitter, filterQ: 2.2 });
      playTone(ctx, v, { type: 'triangle', freqStart: 520 + jitter * 0.5, freqEnd: 140, duration: 0.045, gainPeak: 0.2, filterType: 'lowpass', filterFreq: 1500 });
      break;
    case 'capture':
      playNoise(ctx, v, { duration: 0.024, gainPeak: 0.24, filterFreq: 3600 + jitter, filterQ: 1.8 });
      playTone(ctx, v, { type: 'triangle', freqStart: 640, freqEnd: 115, duration: 0.06, gainPeak: 0.26, filterType: 'lowpass', filterFreq: 1600 });
      playNoise(ctx, v, { duration: 0.022, gainPeak: 0.16, delay: 0.026, filterFreq: 2100, filterQ: 1.8 });
      break;
    case 'castle':
      playNoise(ctx, v, { duration: 0.018, gainPeak: 0.17, filterFreq: 3200, filterQ: 2.2 });
      playTone(ctx, v, { type: 'triangle', freqStart: 480, freqEnd: 140, duration: 0.042, gainPeak: 0.18 });
      playNoise(ctx, v, { duration: 0.02, gainPeak: 0.19, delay: 0.08, filterFreq: 3800, filterQ: 2.2 });
      playTone(ctx, v, { type: 'triangle', freqStart: 560, freqEnd: 160, duration: 0.045, gainPeak: 0.2, delay: 0.08 });
      break;
    case 'check':
      playNoise(ctx, v, { duration: 0.02, gainPeak: 0.18, filterFreq: 3600, filterQ: 2 });
      playTone(ctx, v, { type: 'sine', freqStart: 987.77, freqEnd: 783.99, duration: 0.14, gainPeak: 0.18 });
      break;
    case 'promote':
      playNoise(ctx, v, { duration: 0.018, gainPeak: 0.16, filterFreq: 3500, filterQ: 2 });
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 523.25, duration: 0.08, gainPeak: 0.14 });
      playTone(ctx, v, { type: 'sine', freqStart: 783.99, freqEnd: 783.99, duration: 0.1, gainPeak: 0.15, delay: 0.065 });
      playTone(ctx, v, { type: 'sine', freqStart: 1046.5, freqEnd: 1046.5, duration: 0.16, gainPeak: 0.14, delay: 0.13 });
      break;
    case 'checkmate':
      playNoise(ctx, v, { duration: 0.035, gainPeak: 0.25, filterFreq: 3100, filterQ: 1.6 });
      playTone(ctx, v, { type: 'triangle', freqStart: 420, freqEnd: 85, duration: 0.12, gainPeak: 0.28, filterType: 'lowpass', filterFreq: 1100 });
      playTone(ctx, v, { type: 'sine', freqStart: 587.33, freqEnd: 587.33, duration: 0.24, gainPeak: 0.14, delay: 0.09 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 880, duration: 0.34, gainPeak: 0.16, delay: 0.18 });
      break;
    case 'draw':
      playNoise(ctx, v, { duration: 0.018, gainPeak: 0.14, filterFreq: 2800, filterQ: 2 });
      playTone(ctx, v, { type: 'sine', freqStart: 523.25, freqEnd: 493.88, duration: 0.2, gainPeak: 0.13, delay: 0.04 });
      break;
    case 'resign':
      playNoise(ctx, v, { duration: 0.02, gainPeak: 0.16, filterFreq: 2400, filterQ: 1.8 });
      playTone(ctx, v, { type: 'triangle', freqStart: 360, freqEnd: 240, duration: 0.22, gainPeak: 0.15, delay: 0.04 });
      playTone(ctx, v, { type: 'triangle', freqStart: 240, freqEnd: 165, duration: 0.28, gainPeak: 0.15, delay: 0.2 });
      break;
    case 'lowTime':
      playNoise(ctx, v, { duration: 0.014, gainPeak: 0.15, filterFreq: 4500, filterQ: 3 });
      playTone(ctx, v, { type: 'sine', freqStart: 1200, freqEnd: 960, duration: 0.04, gainPeak: 0.1 });
      break;
    case 'timeout':
      playTone(ctx, v, { type: 'triangle', freqStart: 620, freqEnd: 420, duration: 0.14, gainPeak: 0.17 });
      playTone(ctx, v, { type: 'triangle', freqStart: 480, freqEnd: 260, duration: 0.24, gainPeak: 0.18, delay: 0.16 });
      break;
    case 'takeback':
      playNoise(ctx, v, { duration: 0.015, gainPeak: 0.14, filterFreq: 2900, filterQ: 2.5 });
      playNoise(ctx, v, { duration: 0.015, gainPeak: 0.12, delay: 0.055, filterFreq: 2200, filterQ: 2.5 });
      break;
    case 'hint':
      playNoise(ctx, v, { duration: 0.014, gainPeak: 0.12, filterFreq: 3800, filterQ: 2.5 });
      playTone(ctx, v, { type: 'sine', freqStart: 880, freqEnd: 1174.66, duration: 0.12, gainPeak: 0.12, delay: 0.02 });
      break;
    case 'gameover':
      playTone(ctx, v, { type: 'sine', freqStart: 440, freqEnd: 440, duration: 0.2, gainPeak: 0.13 });
      playTone(ctx, v, { type: 'sine', freqStart: 659.25, freqEnd: 659.25, duration: 0.28, gainPeak: 0.14, delay: 0.12 });
      break;
    case 'illegal':
      playNoise(ctx, v, { duration: 0.02, gainPeak: 0.15, filterFreq: 1400, filterQ: 1.5 });
      playTone(ctx, v, { type: 'triangle', freqStart: 170, freqEnd: 105, duration: 0.075, gainPeak: 0.16 });
      break;
  }
}

function dispatchPackSound(ctx: AudioContext, pack: SoundPackId, type: ChessSoundType, volumeScale: number) {
  switch (pack) {
    case 'classic-wood':
      playClassicWood(ctx, type, volumeScale);
      break;
    case 'marble-hall':
      playMarbleHall(ctx, type, volumeScale);
      break;
    case 'arcade-8bit':
      playArcade8Bit(ctx, type, volumeScale);
      break;
    case 'zen-bamboo':
      playZenBamboo(ctx, type, volumeScale);
      break;
    case 'cyber-synth':
      playCyberSynth(ctx, type, volumeScale);
      break;
    case 'mechanical-click':
      playMechanicalClick(ctx, type, volumeScale);
      break;
  }
}

function normalizeSoundOptions(
  options: boolean | Partial<SoundPreferencesSnapshot>
): SoundPreferencesSnapshot {
  if (typeof options === 'boolean') {
    return { ...DEFAULT_SOUND_PREFERENCES, muted: options };
  }
  return {
    muted: options.muted ?? DEFAULT_SOUND_PREFERENCES.muted,
    soundPack: isValidSoundPackId(options.soundPack)
      ? options.soundPack
      : DEFAULT_SOUND_PREFERENCES.soundPack,
    soundVolume: clampSoundVolume(options.soundVolume, DEFAULT_SOUND_PREFERENCES.soundVolume),
    soundMoveCapture: options.soundMoveCapture ?? DEFAULT_SOUND_PREFERENCES.soundMoveCapture,
    soundCheckAlerts: options.soundCheckAlerts ?? DEFAULT_SOUND_PREFERENCES.soundCheckAlerts,
    soundMatchEvents: options.soundMatchEvents ?? DEFAULT_SOUND_PREFERENCES.soundMatchEvents,
    soundClockAlerts: options.soundClockAlerts ?? DEFAULT_SOUND_PREFERENCES.soundClockAlerts,
    soundUiCues: options.soundUiCues ?? DEFAULT_SOUND_PREFERENCES.soundUiCues,
  };
}

export function playChessSound(
  type: ChessSoundType,
  options: boolean | Partial<SoundPreferencesSnapshot>
) {
  const snapshot = normalizeSoundOptions(options);
  if (!shouldPlaySoundEvent(type, snapshot)) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const volumeScale = Math.max(0, Math.min(1, snapshot.soundVolume / 100));
    dispatchPackSound(ctx, snapshot.soundPack, type, volumeScale);
  } catch {
  }
}

export function previewSoundEvent(
  type: ChessSoundType,
  pack: SoundPackId,
  volume: number
) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const effectiveVolume = clampSoundVolume(volume, DEFAULT_SOUND_PREFERENCES.soundVolume);
    const volumeScale = Math.max(0.15, Math.min(1, effectiveVolume / 100));
    dispatchPackSound(ctx, pack, type, volumeScale);
  } catch {
  }
}

export function previewSoundPack(pack: SoundPackId, volume: number) {
  previewSoundEvent('capture', pack, volume);
}
