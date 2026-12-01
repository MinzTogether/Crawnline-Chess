export type SoundPackId =
  | 'classic-wood'
  | 'marble-hall'
  | 'arcade-8bit'
  | 'zen-bamboo'
  | 'cyber-synth'
  | 'mechanical-click';

export type ChessSoundType =
  | 'matchStart'
  | 'select'
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'checkmate'
  | 'promote'
  | 'draw'
  | 'resign'
  | 'lowTime'
  | 'timeout'
  | 'takeback'
  | 'hint'
  | 'gameover'
  | 'illegal';

export type SoundChannelId =
  | 'moveCapture'
  | 'checkAlerts'
  | 'matchEvents'
  | 'clockAlerts'
  | 'uiCues';

export interface SoundPackMeta {
  id: SoundPackId;
  name: string;
  tagline: string;
  badge: string;
}

export interface SoundPreferencesSnapshot {
  muted: boolean;
  soundPack: SoundPackId;
  soundVolume: number;
  soundMoveCapture: boolean;
  soundCheckAlerts: boolean;
  soundMatchEvents: boolean;
  soundClockAlerts: boolean;
  soundUiCues: boolean;
}

export const SOUND_PACKS: SoundPackMeta[] = [
  {
    id: 'classic-wood',
    name: 'Classic Wood',
    tagline: 'Warm hardwood tournament clacks and balanced acoustic chimes.',
    badge: 'Wood',
  },
  {
    id: 'marble-hall',
    name: 'Marble & Stone',
    tagline: 'Crisp mineral taps with resonant concert-hall bell accents.',
    badge: 'Stone',
  },
  {
    id: 'arcade-8bit',
    name: '8-Bit Arcade',
    tagline: 'Retro chiptune pulses, square-wave captures, and pixel fanfares.',
    badge: 'Retro',
  },
  {
    id: 'zen-bamboo',
    name: 'Zen Bamboo',
    tagline: 'Hollow bamboo knocks and calm pentatonic harmonic bells.',
    badge: 'Zen',
  },
  {
    id: 'cyber-synth',
    name: 'Cyber Synth',
    tagline: 'Sleek futuristic sweeps, filtered synths, and sharp alerts.',
    badge: 'Synth',
  },
  {
    id: 'mechanical-click',
    name: 'Tactile Switch',
    tagline: 'Snappy mechanical key clicks with ultra-clean digital cues.',
    badge: 'Tactile',
  },
];

export const DEFAULT_SOUND_PREFERENCES: SoundPreferencesSnapshot = {
  muted: false,
  soundPack: 'classic-wood',
  soundVolume: 80,
  soundMoveCapture: true,
  soundCheckAlerts: true,
  soundMatchEvents: true,
  soundClockAlerts: true,
  soundUiCues: true,
};

const VALID_SOUND_PACK_IDS = new Set<string>(SOUND_PACKS.map((pack) => pack.id));

export function isValidSoundPackId(value: unknown): value is SoundPackId {
  return typeof value === 'string' && VALID_SOUND_PACK_IDS.has(value);
}

export function clampSoundVolume(value: unknown, fallback = DEFAULT_SOUND_PREFERENCES.soundVolume): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function getSoundPackMeta(packId: SoundPackId): SoundPackMeta {
  return SOUND_PACKS.find((pack) => pack.id === packId) ?? SOUND_PACKS[0];
}

export function getSoundChannelForEvent(type: ChessSoundType): SoundChannelId {
  switch (type) {
    case 'move':
    case 'capture':
    case 'castle':
    case 'promote':
      return 'moveCapture';
    case 'check':
    case 'illegal':
      return 'checkAlerts';
    case 'matchStart':
    case 'checkmate':
    case 'draw':
    case 'resign':
    case 'gameover':
      return 'matchEvents';
    case 'lowTime':
    case 'timeout':
      return 'clockAlerts';
    case 'select':
    case 'takeback':
    case 'hint':
      return 'uiCues';
  }
}

export function shouldPlaySoundEvent(
  type: ChessSoundType,
  prefs: SoundPreferencesSnapshot
): boolean {
  if (prefs.muted) return false;
  if (clampSoundVolume(prefs.soundVolume, 0) <= 0) return false;
  const channel = getSoundChannelForEvent(type);
  switch (channel) {
    case 'moveCapture':
      return prefs.soundMoveCapture;
    case 'checkAlerts':
      return prefs.soundCheckAlerts;
    case 'matchEvents':
      return prefs.soundMatchEvents;
    case 'clockAlerts':
      return prefs.soundClockAlerts;
    case 'uiCues':
      return prefs.soundUiCues;
  }
}

export function resolveMoveSoundKind(flags: {
  gameEnded: boolean;
  isCheckmate?: boolean;
  isCheck: boolean;
  isPromotion: boolean;
  isCastle: boolean;
  isCapture: boolean;
}): ChessSoundType {
  if (flags.isCheckmate) return 'checkmate';
  if (flags.gameEnded) return 'draw';
  if (flags.isCheck) return 'check';
  if (flags.isPromotion) return 'promote';
  if (flags.isCastle) return 'castle';
  if (flags.isCapture) return 'capture';
  return 'move';
}
