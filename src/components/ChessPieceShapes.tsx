import React from 'react';
import type { PieceSymbol } from 'chess.js';
import type { PieceShapeId } from '../types/preferences';

export interface PieceShapeRenderProps {
  type: PieceSymbol;
  isWhite: boolean;
  fill: string;
  stroke: string;
  detailStroke: string;
}

function renderBauhausShape({ type, isWhite, fill, stroke, detailStroke }: PieceShapeRenderProps) {
  return (
    <g fill={fill} stroke={stroke} strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter">
      {type === 'p' && (
        <>
          <rect x="11" y="34" width="23" height="5" />
          <path d="M15 34 L18 22.5 H27 L30 34 Z" />
          <circle cx="22.5" cy="15.5" r="5.8" />
          <line x1="15" y1="34" x2="30" y2="34" stroke={detailStroke} strokeWidth="1.2" />
          {!isWhite && <line x1="18" y1="22.5" x2="27" y2="22.5" stroke={detailStroke} strokeWidth="1.2" />}
        </>
      )}

      {type === 'r' && (
        <>
          <rect x="9" y="35" width="27" height="4" />
          <rect x="12" y="31" width="21" height="4" />
          <rect x="15" y="17" width="15" height="14" />
          <path d="M11 17 V9 H16 V13 H20 V9 H25 V13 H29 V9 H34 V17 Z" />
          <line x1="15" y1="24" x2="30" y2="24" stroke={detailStroke} strokeWidth="1.25" />
          {!isWhite && (
            <>
              <line x1="12" y1="17" x2="33" y2="17" stroke={detailStroke} strokeWidth="1.2" />
              <line x1="13" y1="31" x2="32" y2="31" stroke={detailStroke} strokeWidth="1.2" />
              <line x1="10" y1="35" x2="35" y2="35" stroke={detailStroke} strokeWidth="1.2" />
            </>
          )}
        </>
      )}

      {type === 'n' && (
        <>
          <rect x="10" y="35" width="25" height="4" />
          <path d="M15 35 V26 L9 24 V17 L18 10 H24 L25 13 H31 V20 H34 V35 Z" />
          <rect x="16" y="15.5" width="2.6" height="2.6" fill={detailStroke} stroke="none" />
          <path d="M24 14 V25 H30 V35" fill="none" stroke={detailStroke} strokeWidth="1.3" />
          {!isWhite && <line x1="11" y1="35" x2="34" y2="35" stroke={detailStroke} strokeWidth="1.2" />}
        </>
      )}

      {type === 'b' && (
        <>
          <rect x="10" y="35" width="25" height="4" />
          <path d="M14.5 35 L18 25 H27 L30.5 35 Z" />
          <path d="M22.5 7 L32.5 17 L22.5 27 L12.5 17 Z" />
          <path d="M18.2 12.7 L26.8 21.3 M26.8 12.7 L18.2 21.3" fill="none" stroke={detailStroke} strokeWidth="1.6" />
          {!isWhite && <line x1="11" y1="35" x2="34" y2="35" stroke={detailStroke} strokeWidth="1.2" />}
        </>
      )}

      {type === 'q' && (
        <>
          <rect x="9" y="35" width="27" height="4" />
          <rect x="12" y="29" width="21" height="6" />
          <path d="M10.5 29 L14 17.5 L22.5 22.5 L31 17.5 L34.5 29 Z" />
          <circle cx="22.5" cy="12" r="4.8" />
          <circle cx="12.5" cy="14.5" r="2.2" />
          <circle cx="32.5" cy="14.5" r="2.2" />
          <line x1="12" y1="29" x2="33" y2="29" stroke={detailStroke} strokeWidth="1.25" />
          {!isWhite && (
            <>
              <line x1="10" y1="35" x2="35" y2="35" stroke={detailStroke} strokeWidth="1.2" />
              <circle cx="22.5" cy="12" r="2.1" fill="none" stroke={detailStroke} strokeWidth="1.15" />
            </>
          )}
        </>
      )}

      {type === 'k' && (
        <>
          <rect x="9" y="35" width="27" height="4" />
          <rect x="12" y="30" width="21" height="5" />
          <rect x="15" y="16" width="15" height="14" />
          <rect x="9.5" y="19" width="5.5" height="8" />
          <rect x="30" y="19" width="5.5" height="8" />
          <path d="M20.2 6 H24.8 V9.8 H28.6 V14.2 H24.8 V16 H20.2 V14.2 H16.4 V9.8 H20.2 Z" />
          <line x1="15" y1="23" x2="30" y2="23" stroke={detailStroke} strokeWidth="1.3" />
          {!isWhite && (
            <>
              <path d="M15 16 V30 M30 16 V30 M12.5 30 H32.5 M10 35 H35 M19.5 16 H25.5" fill="none" stroke={detailStroke} strokeWidth="1.2" />
            </>
          )}
        </>
      )}
    </g>
  );
}

function renderPixelShape({ type, fill, stroke, detailStroke }: PieceShapeRenderProps) {
  return (
    <g
      fill={fill}
      stroke={stroke}
      strokeWidth="1.4"
      strokeLinecap="square"
      strokeLinejoin="miter"
      shapeRendering="crispEdges"
    >
      {type === 'p' && (
        <>
          <path d="M19.5 9.5 H25.5 V12 H28 V17.5 H25.5 V20 H27.5 V22.5 H25.5 V25 H28.5 V30 H32.5 V32.5 H35 V37.5 H10 V32.5 H12.5 V30 H16.5 V25 H19.5 V22.5 H17.5 V20 H19.5 V17.5 H17 V12 H19.5 Z" />
          <rect x="19" y="20.5" width="7" height="1.8" fill={detailStroke} stroke="none" />
          <rect x="12.5" y="32.5" width="20" height="2" fill={detailStroke} stroke="none" />
        </>
      )}

      {type === 'r' && (
        <>
          <path d="M10 10 H15 V15 H20 V10 H25 V15 H30 V10 H35 V20 H30 V30 H32.5 V32.5 H35 V37.5 H10 V32.5 H12.5 V30 H15 V20 H10 Z" />
          <rect x="15" y="19" width="15" height="2" fill={detailStroke} stroke="none" />
          <rect x="15" y="29" width="15" height="2" fill={detailStroke} stroke="none" />
          <rect x="12.5" y="33" width="20" height="1.8" fill={detailStroke} stroke="none" />
        </>
      )}

      {type === 'n' && (
        <>
          <path d="M20 7.5 H25 V10 H30 V12.5 H32.5 V17.5 H35 V32.5 H37.5 V37.5 H10 V32.5 H12.5 V27.5 H17.5 V25 H22.5 V22.5 H15 V25 H10 V20 H12.5 V15 H15 V12.5 H17.5 V10 H20 Z" />
          <rect x="17.5" y="15" width="2.5" height="2.5" fill={detailStroke} stroke="none" />
          <rect x="27.5" y="15" width="2.5" height="15" fill={detailStroke} stroke="none" />
          <rect x="12.5" y="33" width="22.5" height="1.8" fill={detailStroke} stroke="none" />
        </>
      )}

      {type === 'b' && (
        <>
          <path d="M20 7.5 H25 V10 H27.5 V12.5 H30 V22.5 H27.5 V27.5 H30 V32.5 H35 V37.5 H10 V32.5 H15 V27.5 H17.5 V22.5 H15 V12.5 H17.5 V10 H20 Z" />
          <rect x="21.3" y="13.5" width="2.4" height="7.5" fill={detailStroke} stroke="none" />
          <rect x="18.7" y="16" width="7.6" height="2.4" fill={detailStroke} stroke="none" />
          <rect x="15" y="32.5" width="15" height="2" fill={detailStroke} stroke="none" />
        </>
      )}

      {type === 'q' && (
        <>
          <path d="M7.5 12.5 H12.5 V17.5 H15 V10 H20 V17.5 H20.5 V7.5 H24.5 V17.5 H25 V10 H30 V17.5 H32.5 V12.5 H37.5 V22.5 H35 V27.5 H32.5 V32.5 H35 V37.5 H10 V32.5 H12.5 V27.5 H10 V22.5 H7.5 Z" />
          <rect x="12.5" y="27.5" width="20" height="2" fill={detailStroke} stroke="none" />
          <rect x="12.5" y="32.5" width="20" height="2" fill={detailStroke} stroke="none" />
        </>
      )}

      {type === 'k' && (
        <>
          <path d="M20 5 H25 V10 H30 V15 H25 V17.5 H32.5 V20 H37.5 V27.5 H35 V32.5 H35 V37.5 H10 V32.5 H10 V27.5 H7.5 V20 H12.5 V17.5 H20 V15 H15 V10 H20 Z" />
          <rect x="12.5" y="27.5" width="20" height="2" fill={detailStroke} stroke="none" />
          <rect x="12.5" y="32.5" width="20" height="2" fill={detailStroke} stroke="none" />
          <rect x="21.3" y="19.5" width="2.4" height="6.5" fill={detailStroke} stroke="none" />
        </>
      )}
    </g>
  );
}

function renderGothicShape({ type, fill, stroke, detailStroke }: PieceShapeRenderProps) {
  return (
    <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {type === 'p' && (
        <>
          <path d="M22.5 7.5 C26.2 11 26.8 14.8 22.5 18 C18.2 14.8 18.8 11 22.5 7.5 Z" />
          <path d="M16 20 L22.5 18.2 L29 20 L26.2 22.8 H18.8 Z" />
          <path d="M18.8 22.8 C18.4 28.5 15.2 33 10.5 36.2 L12.5 39 H32.5 L34.5 36.2 C29.8 33 26.6 28.5 26.2 22.8 Z" />
          <path d="M22.5 25 V35.5 M14.5 36 H30.5" fill="none" stroke={detailStroke} strokeWidth="1.15" />
        </>
      )}

      {type === 'r' && (
        <>
          <path d="M11 16 L12.5 8 L16.5 12.5 L19 12.5 L22.5 7.5 L26 12.5 L28.5 12.5 L32.5 8 L34 16 L30 19.5 H15 Z" />
          <path d="M15 19.5 C16.2 25.5 15 30.5 11.5 35.5 L10 39 H35 L33.5 35.5 C30 30.5 28.8 25.5 30 19.5 Z" />
          <path d="M20 31.5 V24 C20 21.8 22.5 20 22.5 20 C22.5 20 25 21.8 25 24 V31.5 Z" fill="none" stroke={detailStroke} strokeWidth="1.25" />
          <path d="M13 35.5 H32" fill="none" stroke={detailStroke} strokeWidth="1.15" />
        </>
      )}

      {type === 'n' && (
        <>
          <path d="M11 39 L13.5 35.2 H32.5 L34.5 39 Z" />
          <path d="M14.5 35.2 C15.2 30 20.8 26.8 21.5 22.5 C18 24.5 14 27 10.5 26.5 C8.5 25 8.5 22 10.8 19.2 L14.5 13 L14.2 8 L18.5 11 L21.8 7.5 L23.5 10.8 C29.5 12 34 17.5 35 25.5 L32.5 27 L34.2 30.5 L31.8 35.2 Z" />
          <path d="M15.2 15.8 L17.6 14.5 L16.4 17 Z" fill={detailStroke} stroke="none" />
          <path d="M24 13.5 C28.5 15.5 31.2 21 30.5 32.5" fill="none" stroke={detailStroke} strokeWidth="1.25" />
        </>
      )}

      {type === 'b' && (
        <>
          <path d="M22.5 6 L24.8 9.2 L22.5 11.4 L20.2 9.2 Z" />
          <path d="M22.5 11.4 C29.2 15.5 29.8 22.5 26.2 26.8 H18.8 C15.2 22.5 15.8 15.5 22.5 11.4 Z" />
          <path d="M14.8 28.5 L18.8 26.8 H26.2 L30.2 28.5 L27 30.8 H18 Z" />
          <path d="M18 30.8 C16.5 34 13 35.5 10 37.5 L12.5 39.2 H32.5 L35 37.5 C32 35.5 28.5 34 27 30.8 Z" />
          <path d="M22.5 15 V23.5 M19.5 18.8 H25.5" fill="none" stroke={detailStroke} strokeWidth="1.3" />
        </>
      )}

      {type === 'q' && (
        <>
          <path d="M22.5 6 L24.3 8.4 L22.5 10.6 L20.7 8.4 Z" />
          <path d="M13.5 8.5 L15 10.5 L13.5 12.5 L12 10.5 Z" />
          <path d="M31.5 8.5 L33 10.5 L31.5 12.5 L30 10.5 Z" />
          <path d="M11.5 28.5 L7.5 13 L14.5 22.5 L14.5 12.5 L19.5 22 L22.5 10.6 L25.5 22 L30.5 12.5 L30.5 22.5 L37.5 13 L33.5 28.5 Z" />
          <path d="M11.5 28.5 C13.5 31.5 12.5 35 10 37.8 L12.5 39.2 H32.5 L35 37.8 C32.5 35 31.5 31.5 33.5 28.5 Z" />
          <path d="M14 31.5 H31 M18.5 31.5 L17 37.5 M22.5 31.5 V37.5 M26.5 31.5 L28 37.5" fill="none" stroke={detailStroke} strokeWidth="1.15" />
        </>
      )}

      {type === 'k' && (
        <>
          <path d="M20.8 6 H24.2 L23.4 9.2 L26.8 8.4 V11.6 L23.4 10.8 L24 13.8 H21 L21.6 10.8 L18.2 11.6 V8.4 L21.6 9.2 Z" />
          <path d="M22.5 13.8 L26.5 21.5 L33 15.5 C37.2 19.5 36.2 26.2 32.5 29.8 L34.2 36.5 L32 39.2 H13 L10.8 36.5 L12.5 29.8 C8.8 26.2 7.8 19.5 12 15.5 L18.5 21.5 Z" />
          <path d="M13 30 H32 M12.2 34.8 H32.8 M22.5 18 V30" fill="none" stroke={detailStroke} strokeWidth="1.25" />
        </>
      )}
    </g>
  );
}

function renderMinimalShape({ type, fill, stroke, detailStroke }: PieceShapeRenderProps) {
  return (
    <g fill={fill} stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {type === 'p' && (
        <>
          <circle cx="22.5" cy="14.5" r="5.3" />
          <path d="M12 38.5 C12 31.2 15.2 25.8 18.8 22.6 H26.2 C29.8 25.8 33 31.2 33 38.5 Z" />
        </>
      )}

      {type === 'r' && (
        <>
          <path d="M11.5 38.5 V34 L14.5 31.2 V17.5 L11.5 14.8 V9.5 H16.8 V13 H20 V9.5 H25 V13 H28.2 V9.5 H33.5 V14.8 L30.5 17.5 V31.2 L33.5 34 V38.5 Z" />
          <line x1="15" y1="31.5" x2="30" y2="31.5" stroke={detailStroke} strokeWidth="1.4" />
        </>
      )}

      {type === 'n' && (
        <>
          <path d="M11.5 38.5 C12 31.5 17 28 20.5 23.5 C17 25 13 26.5 10.5 25 C8.5 23.8 8.8 20.8 11.2 18 L17.5 11.2 L19.2 8 L22.8 10.4 C30.5 11.2 35.5 18 34.8 38.5 Z" />
          <circle cx="17.2" cy="15.8" r="1.35" fill={detailStroke} stroke="none" />
          <path d="M13 34.8 H33" fill="none" stroke={detailStroke} strokeWidth="1.4" />
        </>
      )}

      {type === 'b' && (
        <>
          <circle cx="22.5" cy="8.8" r="2.6" />
          <path d="M22.5 12 C14.5 15.5 14.5 25.5 18 29.8 L11.5 35.8 V38.5 H33.5 V35.8 L27 29.8 C30.5 25.5 30.5 15.5 22.5 12 Z" />
          <path d="M23.5 18.8 L28.2 14.2" fill="none" stroke={detailStroke} strokeWidth="2.1" />
          <line x1="17.5" y1="30" x2="27.5" y2="30" stroke={detailStroke} strokeWidth="1.4" />
        </>
      )}

      {type === 'q' && (
        <>
          <circle cx="9" cy="14" r="2.3" />
          <circle cx="22.5" cy="9.5" r="2.6" />
          <circle cx="36" cy="14" r="2.3" />
          <path d="M11.5 38.5 V34.2 L9.5 16.5 L17.5 25 L22.5 12.2 L27.5 25 L35.5 16.5 L33.5 34.2 V38.5 Z" />
          <line x1="12.5" y1="33.8" x2="32.5" y2="33.8" stroke={detailStroke} strokeWidth="1.4" />
        </>
      )}

      {type === 'k' && (
        <>
          <path d="M22.5 6.5 V14.2 M18.8 10 H26.2" fill="none" stroke={stroke} strokeWidth="2.2" />
          <path d="M12 38.5 V32 C8.5 28.5 7.5 21.5 12.2 18.5 C16.2 16 20.2 18.5 22.5 22.5 C24.8 18.5 28.8 16 32.8 18.5 C37.5 21.5 36.5 28.5 33 32 V38.5 Z" />
          <line x1="12.5" y1="32.5" x2="32.5" y2="32.5" stroke={detailStroke} strokeWidth="1.5" />
        </>
      )}
    </g>
  );
}

function renderMedallionShape({ type, isWhite, fill, stroke, detailStroke }: PieceShapeRenderProps) {
  const emblemColor = isWhite ? stroke : detailStroke;
  const ringStroke = isWhite ? stroke : detailStroke;

  return (
    <g>
      <circle cx="22.5" cy="22.5" r="18.2" fill={fill} stroke={stroke} strokeWidth="1.8" />
      <circle
        cx="22.5"
        cy="22.5"
        r="14.6"
        fill="none"
        stroke={ringStroke}
        strokeWidth="1.25"
        strokeDasharray="2.5 1.8"
        opacity="0.72"
      />
      <circle cx="22.5" cy="22.5" r="12.5" fill="none" stroke={ringStroke} strokeWidth="1.05" opacity="0.9" />

      {type === 'p' && (
        <g fill={emblemColor} stroke="none">
          <circle cx="22.5" cy="17.2" r="3.4" />
          <path d="M16.5 29.8 C16.8 25.2 19 22 22.5 21.5 C26 22 28.2 25.2 28.5 29.8 Z" />
        </g>
      )}

      {type === 'r' && (
        <path
          d="M15.8 30 V27.5 H17.5 V19.5 H15.8 V15.2 H18.8 V17.5 H21 V15.2 H24 V17.5 H26.2 V15.2 H29.2 V19.5 H27.5 V27.5 H29.2 V30 Z"
          fill={emblemColor}
          stroke="none"
        />
      )}

      {type === 'n' && (
        <g fill={emblemColor} stroke="none">
          <path d="M16 30 C16.5 26 19.8 24.5 21 21.8 C18.8 22.8 16.5 23.2 15.2 22 C14.5 21.2 15 19.2 16.5 17.5 L20.2 14 L21.4 12.2 L23.5 14 C28 14.8 30.2 19 29.4 30 Z" />
          <circle cx="19.8" cy="17.2" r="1.1" fill={fill} />
        </g>
      )}

      {type === 'b' && (
        <g fill={emblemColor} stroke="none">
          <circle cx="22.5" cy="13.4" r="1.8" />
          <path d="M22.5 15.5 C17.8 18 17.8 23.5 19.8 26.2 L16 29.8 H29 L25.2 26.2 C27.2 23.5 27.2 18 22.5 15.5 Z" />
          <path d="M22.8 19.6 L25.8 16.8" stroke={fill} strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}

      {type === 'q' && (
        <g fill={emblemColor} stroke="none">
          <circle cx="14.2" cy="17.2" r="1.5" />
          <circle cx="22.5" cy="14" r="1.7" />
          <circle cx="30.8" cy="17.2" r="1.5" />
          <path d="M16.2 29.8 L14.8 19 L19.5 23.5 L22.5 16.2 L25.5 23.5 L30.2 19 L28.8 29.8 Z" />
        </g>
      )}

      {type === 'k' && (
        <g fill={emblemColor} stroke="none">
          <path d="M21.4 11.8 H23.6 V14.2 H26 V16.4 H23.6 V18.5 H21.4 V16.4 H19 V14.2 H21.4 Z" />
          <path d="M15.8 30 L14.5 21.5 C14.5 18.8 18 17.8 21.2 20.5 L22.5 21.8 L23.8 20.5 C27 17.8 30.5 18.8 30.5 21.5 L29.2 30 Z" />
        </g>
      )}
    </g>
  );
}

function renderArtDecoShape({ type, fill, stroke, detailStroke }: PieceShapeRenderProps) {
  return (
    <g fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinecap="square" strokeLinejoin="miter">
      {type === 'p' && (
        <>
          <path d="M11 39 V36 H14 V33 H16.5 L19.2 22.5 H25.8 L28.5 33 H31 V36 H34 V39 Z" />
          <path d="M22.5 9.5 L27.5 14.5 L25.8 20.5 H19.2 L17.5 14.5 Z" />
          <path d="M22.5 12 V36 M16.5 33 H28.5" fill="none" stroke={detailStroke} strokeWidth="1.15" />
        </>
      )}

      {type === 'r' && (
        <>
          <path d="M10 39 V35.5 H13 V31.5 H15.5 V17.5 L12 14.5 V9.5 H17.5 V13 H20.5 V9.5 H24.5 V13 H27.5 V9.5 H33 V14.5 L29.5 17.5 V31.5 H32 V35.5 H35 V39 Z" />
          <path d="M15.5 17.5 H29.5 M19 20 V31.5 M22.5 17.5 V35.5 M26 20 V31.5 M13 35.5 H32" fill="none" stroke={detailStroke} strokeWidth="1.15" />
        </>
      )}

      {type === 'n' && (
        <>
          <path d="M10.5 39 V35.5 H13.5 V32 H31.5 V35.5 H34.5 V39 Z" />
          <path d="M15.5 32 L18.5 24 L10.5 24.5 L8.5 20.5 L15.5 12.5 L18 8.5 L22.5 10.5 L29.5 13 L33.5 20.5 L31.5 32 Z" />
          <path d="M16.5 15 L19 14.2 L17.8 16.5 Z" fill={detailStroke} stroke="none" />
          <path d="M23.5 13.5 L28 16.5 M24 18 L29.2 21 M24.5 22.5 L29.5 25.5" fill="none" stroke={detailStroke} strokeWidth="1.35" />
        </>
      )}

      {type === 'b' && (
        <>
          <path d="M10.5 39 V35.5 H14 V32 H16.5 L18 25.5 L14 22 L17.5 14.5 L22.5 7 L27.5 14.5 L31 22 L27 25.5 L28.5 32 H31 V35.5 H34.5 V39 Z" />
          <path d="M22.5 11.5 V32 M18.5 20 L22.5 16 L26.5 20 M16.5 32 H28.5" fill="none" stroke={detailStroke} strokeWidth="1.2" />
        </>
      )}

      {type === 'q' && (
        <>
          <path d="M10 39 V35.5 H13 V31.5 H15 L11.5 24 L7.5 14.5 L14.5 19.5 L16 10.5 L20 18 L22.5 7.5 L25 18 L29 10.5 L30.5 19.5 L37.5 14.5 L33.5 24 L30 31.5 H32 V35.5 H35 V39 Z" />
          <path d="M15 31.5 H30 M13 24 H32 M22.5 13 V31.5 M18.5 24 L17.5 31.5 M26.5 24 L27.5 31.5" fill="none" stroke={detailStroke} strokeWidth="1.15" />
        </>
      )}

      {type === 'k' && (
        <>
          <path d="M22.5 5.5 L24.8 8.5 H27.5 V11.5 H24.5 V14.5 H28.5 L34.5 19.5 V26.5 L30.5 31.5 H32.5 V35.5 H35.5 V39 H9.5 V35.5 H12.5 V31.5 H14.5 L10.5 26.5 V19.5 L16.5 14.5 H20.5 V11.5 H17.5 V8.5 H20.2 Z" />
          <path d="M22.5 15 V35.5 M18.5 17.5 V31.5 M26.5 17.5 V31.5 M14.5 31.5 H30.5" fill="none" stroke={detailStroke} strokeWidth="1.2" />
        </>
      )}
    </g>
  );
}

export function renderCustomPieceShape(
  shape: Exclude<PieceShapeId, 'staunton'>,
  props: PieceShapeRenderProps
): React.ReactNode {
  switch (shape) {
    case 'bauhaus':
      return renderBauhausShape(props);
    case 'pixel':
      return renderPixelShape(props);
    case 'gothic':
      return renderGothicShape(props);
    case 'minimal':
      return renderMinimalShape(props);
    case 'medallion':
      return renderMedallionShape(props);
    case 'artdeco':
      return renderArtDecoShape(props);
  }
}
