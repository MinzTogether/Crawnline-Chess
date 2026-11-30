import type { PieceSymbol } from 'chess.js';

export type AppIconTone = 'white' | 'black';

export type AppIconId =
  | 'white-king'
  | 'white-queen'
  | 'white-rook'
  | 'white-bishop'
  | 'white-knight'
  | 'white-pawn'
  | 'black-king'
  | 'black-queen'
  | 'black-rook'
  | 'black-bishop'
  | 'black-knight'
  | 'black-pawn';

export interface AppIconMeta {
  id: AppIconId;
  piece: PieceSymbol;
  tone: AppIconTone;
  pieceLabelKey: 'pieceKing' | 'pieceQueen' | 'pieceRook' | 'pieceBishop' | 'pieceKnight' | 'piecePawn';
  name: string;
  subtitle: string;
  imagePath: string;
}

export const APP_ICONS: AppIconMeta[] = [
  // Frosted Translucent White Alabaster Marble Set (6 pieces)
  {
    id: 'white-king',
    piece: 'k',
    tone: 'white',
    pieceLabelKey: 'pieceKing',
    name: 'White Alabaster King',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-king.png',
  },
  {
    id: 'white-queen',
    piece: 'q',
    tone: 'white',
    pieceLabelKey: 'pieceQueen',
    name: 'White Alabaster Queen',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-queen.png',
  },
  {
    id: 'white-rook',
    piece: 'r',
    tone: 'white',
    pieceLabelKey: 'pieceRook',
    name: 'White Alabaster Rook',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-rook.png',
  },
  {
    id: 'white-bishop',
    piece: 'b',
    tone: 'white',
    pieceLabelKey: 'pieceBishop',
    name: 'White Alabaster Bishop',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-bishop.png',
  },
  {
    id: 'white-knight',
    piece: 'n',
    tone: 'white',
    pieceLabelKey: 'pieceKnight',
    name: 'White Alabaster Knight',
    subtitle: 'Frosted white marble',
    imagePath: 'assets/aistudio/file_00000000c0308206a02e728ae05e5ba5_18708c09.png',
  },
  {
    id: 'white-pawn',
    piece: 'p',
    tone: 'white',
    pieceLabelKey: 'piecePawn',
    name: 'White Alabaster Pawn',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-pawn.png',
  },

  // Frosted Translucent Smoked Obsidian Marble Set (6 pieces)
  {
    id: 'black-king',
    piece: 'k',
    tone: 'black',
    pieceLabelKey: 'pieceKing',
    name: 'Black Obsidian King',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-king.png',
  },
  {
    id: 'black-queen',
    piece: 'q',
    tone: 'black',
    pieceLabelKey: 'pieceQueen',
    name: 'Black Obsidian Queen',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-queen.png',
  },
  {
    id: 'black-rook',
    piece: 'r',
    tone: 'black',
    pieceLabelKey: 'pieceRook',
    name: 'Black Obsidian Rook',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-rook.png',
  },
  {
    id: 'black-bishop',
    piece: 'b',
    tone: 'black',
    pieceLabelKey: 'pieceBishop',
    name: 'Black Obsidian Bishop',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-bishop.png',
  },
  {
    id: 'black-knight',
    piece: 'n',
    tone: 'black',
    pieceLabelKey: 'pieceKnight',
    name: 'Black Obsidian Knight',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-knight.png',
  },
  {
    id: 'black-pawn',
    piece: 'p',
    tone: 'black',
    pieceLabelKey: 'piecePawn',
    name: 'Black Obsidian Pawn',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-pawn.png',
  },
];

const VALID_ICON_IDS = new Set<AppIconId>(APP_ICONS.map((ic) => ic.id));

const LEGACY_ICON_MIGRATION: Record<string, AppIconId> = {
  crown: 'white-king',
  knight: 'white-knight',
  rook: 'white-rook',
  queen: 'white-queen',
  shield: 'black-king',
  star: 'white-bishop',
  prism: 'black-queen',
  orbit: 'black-knight',
};

/**
 * Safely resolves any persisted or legacy AppIconId into a valid frosted-marble icon ID.
 */
export function resolveAppIconId(raw: unknown): AppIconId {
  if (typeof raw === 'string') {
    if (VALID_ICON_IDS.has(raw as AppIconId)) {
      return raw as AppIconId;
    }
    if (raw in LEGACY_ICON_MIGRATION) {
      return LEGACY_ICON_MIGRATION[raw];
    }
  }
  return 'white-king';
}

export function getAppIconMeta(iconId: AppIconId): AppIconMeta {
  const safeId = resolveAppIconId(iconId);
  return APP_ICONS.find((ic) => ic.id === safeId) ?? APP_ICONS[0];
}

export function filterAppIcons(filter: 'all' | AppIconTone): AppIconMeta[] {
  if (filter === 'all') return APP_ICONS;
  return APP_ICONS.filter((ic) => ic.tone === filter);
}
