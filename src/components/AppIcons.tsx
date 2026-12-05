import React, { useEffect, useId, useState } from 'react';
import type { PieceSymbol } from 'chess.js';
import {
  APP_ICONS,
  filterAppIconsByCollection,
  getAppIconMeta,
  resolveAppIconId,
  type AppIconCollection,
  type AppIconId,
  type AppIconMeta,
  type AppIconTone,
} from '../utils/appIconCatalog';
import { resolvePublicAssetUrl } from '../utils/assetUrl';

export { APP_ICONS, filterAppIconsByCollection, getAppIconMeta, resolveAppIconId };
export type { AppIconCollection, AppIconId, AppIconMeta, AppIconTone };

interface AppLogoIconProps {
  iconId: AppIconId;
  className?: string;
}

function renderPieceFallbackPaths(
  piece: PieceSymbol,
  bodyFill: string,
  rimStroke: string,
  veinStroke: string,
  sheenColor: string,
  sheenOpacity: number
) {
  switch (piece) {
    case 'k':
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          <path
            d="M32 10V17.5M28.6 13.4H35.4"
            stroke={rimStroke}
            strokeWidth="2.1"
          />
          <path
            d="M27.2 18.8H36.8C37.6 18.8 38.2 19.6 38 20.5L36.5 26.2H27.5L26 20.5C25.8 19.6 26.4 18.8 27.2 18.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M25.5 27.6H38.5C39.2 27.6 39.6 28.4 39.2 29.1L38.2 30.8H25.8L24.8 29.1C24.4 28.4 24.8 27.6 25.5 27.6Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.15"
          />
          <path
            d="M27.6 30.8H36.4L38.2 41.2H25.8L27.6 30.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M22.8 41.2H41.2C42.2 41.2 42.9 42.1 42.7 43.2L42.1 45.8H21.9L21.3 43.2C21.1 42.1 21.8 41.2 22.8 41.2Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M29.4 32.8L31.4 37.8L29.6 40.5" fill="none" stroke={veinStroke} strokeWidth="0.95" />
          <path d="M29.2 21.4L28.8 39.4" fill="none" stroke={sheenColor} strokeWidth="1.6" strokeOpacity={sheenOpacity} />
        </g>
      );

    case 'q':
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          <circle cx="22.8" cy="18.2" r="1.5" fill={bodyFill} stroke={rimStroke} strokeWidth="1" />
          <circle cx="27.4" cy="15.2" r="1.5" fill={bodyFill} stroke={rimStroke} strokeWidth="1" />
          <circle cx="32" cy="13.8" r="1.8" fill={bodyFill} stroke={rimStroke} strokeWidth="1.05" />
          <circle cx="36.6" cy="15.2" r="1.5" fill={bodyFill} stroke={rimStroke} strokeWidth="1" />
          <circle cx="41.2" cy="18.2" r="1.5" fill={bodyFill} stroke={rimStroke} strokeWidth="1" />
          <path
            d="M23.2 19.8L27.2 26.8H36.8L40.8 19.8L36.2 23.4L32 16.4L27.8 23.4L23.2 19.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M26 27.8H38L37 30.8H27L26 27.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.15"
          />
          <path
            d="M28 30.8H36L38.2 41.2H25.8L28 30.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M22.8 41.2H41.2C42.2 41.2 42.9 42.1 42.7 43.2L42.1 45.8H21.9L21.3 43.2C21.1 42.1 21.8 41.2 22.8 41.2Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M29.4 33.4L32 38.4" fill="none" stroke={veinStroke} strokeWidth="0.95" />
          <path d="M29.5 31.8L28.6 39.6" fill="none" stroke={sheenColor} strokeWidth="1.55" strokeOpacity={sheenOpacity} />
        </g>
      );

    case 'r':
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          <path
            d="M23.8 15.8H27.4V19.6H30.2V15.8H33.8V19.6H36.6V15.8H40.2V23.4L37.6 25.8H26.4L23.8 23.4V15.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M26.8 25.8H37.2L38.6 41.2H25.4L26.8 25.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M22.8 41.2H41.2C42.2 41.2 42.9 42.1 42.7 43.2L42.1 45.8H21.9L21.3 43.2C21.1 42.1 21.8 41.2 22.8 41.2Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M31.4 28.4L29.6 35.4L32.6 39.6" fill="none" stroke={veinStroke} strokeWidth="0.95" />
          <path d="M28.6 27.6L27.8 39.4" fill="none" stroke={sheenColor} strokeWidth="1.6" strokeOpacity={sheenOpacity} />
        </g>
      );

    case 'b':
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          <circle cx="32" cy="13.4" r="2.2" fill={bodyFill} stroke={rimStroke} strokeWidth="1.15" />
          <path
            d="M32 15.8C27.4 18.8 25.2 22.8 26.2 27.2H37.8C38.8 22.8 36.6 18.8 32 15.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M34.8 19.6L31.4 24.4" stroke={rimStroke} strokeWidth="1.5" />
          <path
            d="M25.6 27.8H38.4L37.4 30.8H26.6L25.6 27.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.15"
          />
          <path
            d="M28 30.8H36L38.2 41.2H25.8L28 30.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M22.8 41.2H41.2C42.2 41.2 42.9 42.1 42.7 43.2L42.1 45.8H21.9L21.3 43.2C21.1 42.1 21.8 41.2 22.8 41.2Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M29.4 19.4C28.2 21.4 28 24 28.6 26" fill="none" stroke={sheenColor} strokeWidth="1.45" strokeOpacity={sheenOpacity} />
        </g>
      );

    case 'n':
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          <path
            d="M24.8 41.2C24.4 36.2 26.8 32.4 29.8 29.8C27.2 29.6 24.6 30.4 22.8 31.8C21.8 30.4 21.6 28.6 22.6 27.2L27.4 21.4L28.8 15.4L32.4 18.2C38.4 19.2 42.2 24.8 41.6 33.4C41.3 36.6 40.2 39.2 38.8 41.2H24.8Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M22.8 41.2H41.2C42.2 41.2 42.9 42.1 42.7 43.2L42.1 45.8H21.9L21.3 43.2C21.1 42.1 21.8 41.2 22.8 41.2Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M35.2 22.2C38.2 24.4 39.4 28.8 38.6 34.4" fill="none" stroke={sheenColor} strokeWidth="1.45" strokeOpacity={sheenOpacity} />
          <path d="M32.4 27.4L30.2 34.2" fill="none" stroke={veinStroke} strokeWidth="0.95" />
        </g>
      );

    case 'p':
    default:
      return (
        <g strokeLinejoin="round" strokeLinecap="round">
          <circle cx="32" cy="21" r="6.2" fill={bodyFill} stroke={rimStroke} strokeWidth="1.2" />
          <path
            d="M25.6 28H38.4L37.4 31H26.6L25.6 28Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.15"
          />
          <path
            d="M28.2 31H35.8L38.4 41.2H25.6L28.2 31Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path
            d="M22.8 41.2H41.2C42.2 41.2 42.9 42.1 42.7 43.2L42.1 45.8H21.9L21.3 43.2C21.1 42.1 21.8 41.2 22.8 41.2Z"
            fill={bodyFill}
            stroke={rimStroke}
            strokeWidth="1.2"
          />
          <path d="M28.8 18.6C29.8 17.1 31.4 16.6 33 17" fill="none" stroke={sheenColor} strokeWidth="1.5" strokeOpacity={sheenOpacity} />
        </g>
      );
  }
}

const FrostedMarbleFallbackSvg: React.FC<{
  piece: PieceSymbol;
  tone: AppIconTone;
  className?: string;
}> = ({ piece, tone, className }) => {
  const uid = useId().replace(/:/g, '');
  const isWhite = tone === 'white';
  const isPastel = tone === 'pastel';

  const bgId = `fm-bg-${uid}`;
  const bodyId = `fm-body-${uid}`;
  const orbitId = `fm-orbit-${uid}`;
  const rimStroke = isPastel ? '#2A2136' : isWhite ? '#FFFFFF' : '#DDE5F5';
  const veinStroke = isPastel
    ? 'rgba(135, 156, 235, 0.4)'
    : isWhite
      ? 'rgba(130, 140, 158, 0.36)'
      : 'rgba(206, 218, 240, 0.28)';
  const sheenColor = '#FFFFFF';
  const sheenOpacity = isPastel ? 0.9 : isWhite ? 0.85 : 0.45;
  const plinthLight = isPastel ? '#DCE3FC' : isWhite ? '#F7F9FC' : '#586073';
  const plinthDark = isPastel ? '#93A7EC' : isWhite ? '#C4CAD8' : '#262B37';
  const plinthEdge = isPastel ? '#748CE0' : isWhite ? '#AEB6C6' : '#181C26';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="32" y1="0" x2="32" y2="64" gradientUnits="userSpaceOnUse">
          {isPastel ? (
            <>
              <stop offset="0%" stopColor="#879CEB" />
              <stop offset="56%" stopColor="#A9B9F5" />
              <stop offset="100%" stopColor="#C8D4FC" />
            </>
          ) : isWhite ? (
            <>
              <stop offset="0%" stopColor="#B4B8C4" />
              <stop offset="56%" stopColor="#D6DAE4" />
              <stop offset="100%" stopColor="#F4F5F8" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#262933" />
              <stop offset="58%" stopColor="#3B404E" />
              <stop offset="100%" stopColor="#6D7486" />
            </>
          )}
        </linearGradient>

        <linearGradient id={bodyId} x1="20" y1="12" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          {isPastel ? (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="65%" stopColor="#F4F6FF" />
              <stop offset="100%" stopColor="#D4DCF8" />
            </>
          ) : isWhite ? (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#E6E9F2" />
              <stop offset="100%" stopColor="#C1C7D6" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#5D6579" />
              <stop offset="52%" stopColor="#333948" />
              <stop offset="100%" stopColor="#1B1F2A" />
            </>
          )}
        </linearGradient>

        <linearGradient id={orbitId} x1="10" y1="40" x2="56" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#F5F8FF" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      <rect width="64" height="64" rx="15" fill={`url(#${bgId})`} />

      <g>
        <polygon points="10,49.5 32,42 54,49.5 32,57" fill={plinthLight} />
        <polygon points="10,49.5 32,57 32,60.2 10,52.8" fill={plinthDark} />
        <polygon points="54,49.5 32,57 32,60.2 54,52.8" fill={plinthEdge} />
        <polygon points="21,45.8 32,42 43,45.8 32,49.5" fill={plinthDark} fillOpacity="0.55" />
        <polygon points="17.5,52 24.8,49.5 32,52 24.8,54.5" fill={plinthDark} fillOpacity="0.65" />
        <polygon points="39.2,49.5 46.5,52 39.2,54.5 32,52" fill={plinthDark} fillOpacity="0.65" />
        <polygon points="10,49.5 32,42 54,49.5 32,57" fill="none" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="0.75" />
      </g>

      <path
        d="M11 39.2C10.2 33.4 20.6 27.6 34.4 24.4C45.8 21.8 54.4 22.8 54.8 26.4"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="1.4"
        strokeLinecap="round"
        fill="none"
      />

      {renderPieceFallbackPaths(piece, `url(#${bodyId})`, rimStroke, veinStroke, sheenColor, sheenOpacity)}

      <path
        d="M11 39.2C12.2 43.2 23.4 41.2 36.2 36.8C47.6 32.8 55.4 29.2 54.8 26.4"
        stroke={`url(#${orbitId})`}
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
      <g transform="translate(49.5 30.2)">
        <circle r="3.1" fill="#FFFFFF" fillOpacity="0.42" />
        <path d="M0 -5.2L0.85 -0.85L5.2 0L0.85 0.85L0 5.2L-0.85 0.85L-5.2 0L-0.85 -0.85Z" fill="#FFFFFF" />
      </g>
    </svg>
  );
};

export const AppLogoIcon: React.FC<AppLogoIconProps> = React.memo(({ iconId, className = 'w-9 h-9' }) => {
  const meta = getAppIconMeta(iconId);
  const src = resolvePublicAssetUrl(meta.imagePath);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  const isWhite = meta.tone === 'white';
  const isPastel = meta.tone === 'pastel';

  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden rounded-[24%] shrink-0 select-none ${className}`}
      style={{
        boxShadow: isPastel
          ? '0 4px 12px rgba(84, 102, 186, 0.28), inset 0 0 0 1px rgba(196, 208, 250, 0.72)'
          : isWhite
            ? '0 4px 12px rgba(15, 20, 30, 0.22), inset 0 0 0 1px rgba(255, 255, 255, 0.65)'
            : '0 4px 12px rgba(0, 0, 0, 0.42), inset 0 0 0 1px rgba(220, 232, 255, 0.28)',
        background: isPastel
          ? 'linear-gradient(180deg, #8EA2EE 0%, #B4C3F7 58%, #CFD9FC 100%)'
          : isWhite
            ? 'linear-gradient(180deg, #B6BAC6 0%, #D9DDE6 58%, #F2F4F8 100%)'
            : 'linear-gradient(180deg, #242833 0%, #383E4C 58%, #636B7E 100%)',
      }}
    >
      {imageFailed ? (
        <FrostedMarbleFallbackSvg piece={meta.piece} tone={meta.tone} className="w-full h-full" />
      ) : (
        <img
          src={src}
          alt={meta.name}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className={`w-full h-full object-cover block ${isPastel ? 'scale-[1.035]' : ''}`}
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[24%]"
        style={{
          boxShadow: isPastel
            ? 'inset 0 1px 1px rgba(255, 255, 255, 0.65), inset 0 0 0 1px rgba(110, 128, 210, 0.32)'
            : isWhite
              ? 'inset 0 1px 1px rgba(255, 255, 255, 0.8), inset 0 0 0 1px rgba(120, 128, 146, 0.28)'
              : 'inset 0 1px 1px rgba(235, 242, 255, 0.34), inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
        }}
      />
    </span>
  );
});

AppLogoIcon.displayName = 'AppLogoIcon';

export function syncBrowserFavicon(iconId: AppIconId): void {
  if (typeof document === 'undefined') return;
  const meta = getAppIconMeta(iconId);
  const href = resolvePublicAssetUrl(meta.imagePath);

  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = 'image/png';
  link.href = href;
}
