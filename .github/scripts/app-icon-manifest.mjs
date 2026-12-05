export const DEFAULT_APP_ICON_ID = 'white-king';

export const APP_ICON_MANIFEST = Object.freeze([
  Object.freeze({
    id: 'white-king',
    tone: 'white',
    imagePath: 'app-icons/white-king.png',
    androidAlias: '.MainActivityWhiteKing',
    androidResourceName: 'ic_launcher_white_king',
  }),
  Object.freeze({
    id: 'white-queen',
    tone: 'white',
    imagePath: 'app-icons/white-queen.png',
    androidAlias: '.MainActivityWhiteQueen',
    androidResourceName: 'ic_launcher_white_queen',
  }),
  Object.freeze({
    id: 'white-rook',
    tone: 'white',
    imagePath: 'app-icons/white-rook.png',
    androidAlias: '.MainActivityWhiteRook',
    androidResourceName: 'ic_launcher_white_rook',
  }),
  Object.freeze({
    id: 'white-bishop',
    tone: 'white',
    imagePath: 'app-icons/white-bishop.png',
    androidAlias: '.MainActivityWhiteBishop',
    androidResourceName: 'ic_launcher_white_bishop',
  }),
  Object.freeze({
    id: 'white-knight',
    tone: 'white',
    imagePath: 'assets/aistudio/file_00000000c0308206a02e728ae05e5ba5_18708c09.png',
    androidAlias: '.MainActivityWhiteKnight',
    androidResourceName: 'ic_launcher_white_knight',
  }),
  Object.freeze({
    id: 'white-pawn',
    tone: 'white',
    imagePath: 'app-icons/white-pawn.png',
    androidAlias: '.MainActivityWhitePawn',
    androidResourceName: 'ic_launcher_white_pawn',
  }),
  Object.freeze({
    id: 'black-king',
    tone: 'black',
    imagePath: 'app-icons/black-king.png',
    androidAlias: '.MainActivityBlackKing',
    androidResourceName: 'ic_launcher_black_king',
  }),
  Object.freeze({
    id: 'black-queen',
    tone: 'black',
    imagePath: 'app-icons/black-queen.png',
    androidAlias: '.MainActivityBlackQueen',
    androidResourceName: 'ic_launcher_black_queen',
  }),
  Object.freeze({
    id: 'black-rook',
    tone: 'black',
    imagePath: 'app-icons/black-rook.png',
    androidAlias: '.MainActivityBlackRook',
    androidResourceName: 'ic_launcher_black_rook',
  }),
  Object.freeze({
    id: 'black-bishop',
    tone: 'black',
    imagePath: 'app-icons/black-bishop.png',
    androidAlias: '.MainActivityBlackBishop',
    androidResourceName: 'ic_launcher_black_bishop',
  }),
  Object.freeze({
    id: 'black-knight',
    tone: 'black',
    imagePath: 'app-icons/black-knight.png',
    androidAlias: '.MainActivityBlackKnight',
    androidResourceName: 'ic_launcher_black_knight',
  }),
  Object.freeze({
    id: 'black-pawn',
    tone: 'black',
    imagePath: 'app-icons/black-pawn.png',
    androidAlias: '.MainActivityBlackPawn',
    androidResourceName: 'ic_launcher_black_pawn',
  }),
  Object.freeze({
    id: 'pastel-king',
    tone: 'pastel',
    imagePath: 'app-icons/pastel-king.png',
    androidAlias: '.MainActivityPastelKing',
    androidResourceName: 'ic_launcher_pastel_king',
  }),
  Object.freeze({
    id: 'pastel-queen',
    tone: 'pastel',
    imagePath: 'app-icons/pastel-queen.png',
    androidAlias: '.MainActivityPastelQueen',
    androidResourceName: 'ic_launcher_pastel_queen',
  }),
  Object.freeze({
    id: 'pastel-rook',
    tone: 'pastel',
    imagePath: 'app-icons/pastel-rook.png',
    androidAlias: '.MainActivityPastelRook',
    androidResourceName: 'ic_launcher_pastel_rook',
  }),
  Object.freeze({
    id: 'pastel-bishop',
    tone: 'pastel',
    imagePath: 'app-icons/pastel-bishop.png',
    androidAlias: '.MainActivityPastelBishop',
    androidResourceName: 'ic_launcher_pastel_bishop',
  }),
  Object.freeze({
    id: 'pastel-knight',
    tone: 'pastel',
    imagePath: 'app-icons/pastel-knight.png',
    androidAlias: '.MainActivityPastelKnight',
    androidResourceName: 'ic_launcher_pastel_knight',
  }),
  Object.freeze({
    id: 'pastel-pawn',
    tone: 'pastel',
    imagePath: 'app-icons/pastel-pawn.png',
    androidAlias: '.MainActivityPastelPawn',
    androidResourceName: 'ic_launcher_pastel_pawn',
  }),
]);

export const APP_ICON_MANIFEST_BY_ID = Object.freeze(
  Object.fromEntries(APP_ICON_MANIFEST.map((entry) => [entry.id, entry]))
);
