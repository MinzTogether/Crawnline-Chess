import type { PieceSymbol } from 'chess.js';

export type AppIconTone = 'white' | 'black' | 'pastel';

export type AppIconCollection = 'marble' | 'pastel';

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
  | 'black-pawn'
  | 'pastel-king'
  | 'pastel-queen'
  | 'pastel-rook'
  | 'pastel-bishop'
  | 'pastel-knight'
  | 'pastel-pawn';

export interface AppIconMeta {
  id: AppIconId;
  piece: PieceSymbol;
  tone: AppIconTone;
  collection: AppIconCollection;
  pieceLabelKey: 'pieceKing' | 'pieceQueen' | 'pieceRook' | 'pieceBishop' | 'pieceKnight' | 'piecePawn';
  name: string;
  subtitle: string;
  imagePath: string;
}

export const APP_ICONS: AppIconMeta[] = [
  {
    id: 'white-king',
    piece: 'k',
    tone: 'white',
    collection: 'marble',
    pieceLabelKey: 'pieceKing',
    name: 'White Alabaster King',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-king.png',
  },
  {
    id: 'white-queen',
    piece: 'q',
    tone: 'white',
    collection: 'marble',
    pieceLabelKey: 'pieceQueen',
    name: 'White Alabaster Queen',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-queen.png',
  },
  {
    id: 'white-rook',
    piece: 'r',
    tone: 'white',
    collection: 'marble',
    pieceLabelKey: 'pieceRook',
    name: 'White Alabaster Rook',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-rook.png',
  },
  {
    id: 'white-bishop',
    piece: 'b',
    tone: 'white',
    collection: 'marble',
    pieceLabelKey: 'pieceBishop',
    name: 'White Alabaster Bishop',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-bishop.png',
  },
  {
    id: 'white-knight',
    piece: 'n',
    tone: 'white',
    collection: 'marble',
    pieceLabelKey: 'pieceKnight',
    name: 'White Alabaster Knight',
    subtitle: 'Frosted white marble',
    imagePath: 'assets/aistudio/file_00000000c0308206a02e728ae05e5ba5_18708c09.png',
  },
  {
    id: 'white-pawn',
    piece: 'p',
    tone: 'white',
    collection: 'marble',
    pieceLabelKey: 'piecePawn',
    name: 'White Alabaster Pawn',
    subtitle: 'Frosted white marble',
    imagePath: 'app-icons/white-pawn.png',
  },
  {
    id: 'black-king',
    piece: 'k',
    tone: 'black',
    collection: 'marble',
    pieceLabelKey: 'pieceKing',
    name: 'Black Obsidian King',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-king.png',
  },
  {
    id: 'black-queen',
    piece: 'q',
    tone: 'black',
    collection: 'marble',
    pieceLabelKey: 'pieceQueen',
    name: 'Black Obsidian Queen',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-queen.png',
  },
  {
    id: 'black-rook',
    piece: 'r',
    tone: 'black',
    collection: 'marble',
    pieceLabelKey: 'pieceRook',
    name: 'Black Obsidian Rook',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-rook.png',
  },
  {
    id: 'black-bishop',
    piece: 'b',
    tone: 'black',
    collection: 'marble',
    pieceLabelKey: 'pieceBishop',
    name: 'Black Obsidian Bishop',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-bishop.png',
  },
  {
    id: 'black-knight',
    piece: 'n',
    tone: 'black',
    collection: 'marble',
    pieceLabelKey: 'pieceKnight',
    name: 'Black Obsidian Knight',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-knight.png',
  },
  {
    id: 'black-pawn',
    piece: 'p',
    tone: 'black',
    collection: 'marble',
    pieceLabelKey: 'piecePawn',
    name: 'Black Obsidian Pawn',
    subtitle: 'Smoked obsidian marble',
    imagePath: 'app-icons/black-pawn.png',
  },
  {
    id: 'pastel-king',
    piece: 'k',
    tone: 'pastel',
    collection: 'pastel',
    pieceLabelKey: 'pieceKing',
    name: 'Pastel Sketch King',
    subtitle: 'Pastel periwinkle crayon',
    imagePath: 'app-icons/pastel-king.png',
  },
  {
    id: 'pastel-queen',
    piece: 'q',
    tone: 'pastel',
    collection: 'pastel',
    pieceLabelKey: 'pieceQueen',
    name: 'Pastel Sketch Queen',
    subtitle: 'Pastel periwinkle crayon',
    imagePath: 'app-icons/pastel-queen.png',
  },
  {
    id: 'pastel-rook',
    piece: 'r',
    tone: 'pastel',
    collection: 'pastel',
    pieceLabelKey: 'pieceRook',
    name: 'Pastel Sketch Rook',
    subtitle: 'Pastel periwinkle crayon',
    imagePath: 'app-icons/pastel-rook.png',
  },
  {
    id: 'pastel-bishop',
    piece: 'b',
    tone: 'pastel',
    collection: 'pastel',
    pieceLabelKey: 'pieceBishop',
    name: 'Pastel Sketch Bishop',
    subtitle: 'Pastel periwinkle crayon',
    imagePath: 'app-icons/pastel-bishop.png',
  },
  {
    id: 'pastel-knight',
    piece: 'n',
    tone: 'pastel',
    collection: 'pastel',
    pieceLabelKey: 'pieceKnight',
    name: 'Pastel Sketch Knight',
    subtitle: 'Pastel periwinkle crayon',
    imagePath: 'app-icons/pastel-knight.png',
  },
  {
    id: 'pastel-pawn',
    piece: 'p',
    tone: 'pastel',
    collection: 'pastel',
    pieceLabelKey: 'piecePawn',
    name: 'Pastel Sketch Pawn',
    subtitle: 'Pastel periwinkle crayon',
    imagePath: 'app-icons/pastel-pawn.png',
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

export function filterAppIconsByCollection(collection: 'all' | AppIconCollection): AppIconMeta[] {
  if (collection === 'all') return APP_ICONS;
  return APP_ICONS.filter((ic) => ic.collection === collection);
}
