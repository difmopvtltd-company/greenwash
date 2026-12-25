import React from 'react';
import type { FestivalTheme } from '../../Backend/src/services/heroSettingsService';

/**
 * Crisp vector Santa Hat for branding logo & hero headline accent.
 */
export const SantaHatIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 64 56" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 38C12 20 26 8 44 12C50 13.5 55 19 56 26C51 22 46 21 41 24C36 27 36 33 38 38H12Z"
      fill="#DC2626"
    />
    <path
      d="M14 38C16 24 26 14 40 14C31 18 27 27 28 38H14Z"
      fill="#B91C1C"
      opacity="0.45"
    />
    <circle cx="55" cy="28" r="6" fill="#FFFFFF" />
    <rect x="8" y="36" width="34" height="10" rx="5" fill="#FFFFFF" />
  </svg>
);

/**
 * Top-right pine garland with twinkling Christmas lights and ornaments.
 */
export const ChristmasGarland: React.FC = () => (
  <div className="pointer-events-none absolute top-0 right-0 w-[340px] sm:w-[460px] h-28 overflow-hidden z-20" aria-hidden="true">
    <svg viewBox="0 0 460 110" fill="none" className="w-full h-full">
      {/* Pine boughs */}
      <path d="M40 0 Q150 42 260 18 Q360 44 460 8 L460 0 Z" fill="#14532D" />
      <path d="M70 0 Q175 34 280 12 Q370 36 460 2 L460 0 Z" fill="#166534" />
      <path d="M100 0 Q200 26 300 6 Q385 28 460 0 Z" fill="#15803D" opacity="0.7" />
      {/* Fairy lights */}
      <circle cx="110" cy="14" r="3.5" fill="#FDE047" className="animate-twinkle" />
      <circle cx="175" cy="24" r="3.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '0.5s' }} />
      <circle cx="245" cy="18" r="3.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '1.1s' }} />
      <circle cx="320" cy="24" r="3.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '0.8s' }} />
      <circle cx="395" cy="16" r="3.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '1.4s' }} />
      {/* Hanging ornaments */}
      <line x1="145" y1="20" x2="145" y2="38" stroke="#D97706" strokeWidth="1.5" />
      <circle cx="145" cy="46" r="9" fill="#DC2626" />
      <circle cx="142" cy="43" r="2.5" fill="#FCA5A5" opacity="0.7" />

      <line x1="215" y1="18" x2="215" y2="34" stroke="#D97706" strokeWidth="1.5" />
      <circle cx="215" cy="41" r="7.5" fill="#F59E0B" />
      <circle cx="212.5" cy="38.5" r="2" fill="#FEF3C7" opacity="0.8" />

      <line x1="295" y1="22" x2="295" y2="42" stroke="#D97706" strokeWidth="1.5" />
      <circle cx="295" cy="50" r="9.5" fill="#DC2626" />
      <circle cx="292" cy="47" r="2.5" fill="#FCA5A5" opacity="0.7" />

      <line x1="365" y1="18" x2="365" y2="36" stroke="#D97706" strokeWidth="1.5" />
      <circle cx="365" cy="44" r="8" fill="#F59E0B" />
      <circle cx="362" cy="41" r="2" fill="#FEF3C7" opacity="0.8" />
    </svg>
  </div>
);

/**
 * Bottom snowy ground & gift accent for the Hero section.
 */
export const SnowyHeroDecor: React.FC = () => (
  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 overflow-hidden z-10" aria-hidden="true">
    <svg viewBox="0 0 1440 120" preserveAspectRatio="none" className="w-full h-full">
      <path
        d="M0,70 C240,30 480,100 720,65 C960,30 1200,90 1440,55 L1440,120 L0,120 Z"
        fill="#FFFFFF"
        opacity="0.92"
      />
      <path
        d="M0,92 C320,58 640,112 960,80 C1180,58 1340,95 1440,78 L1440,120 L0,120 Z"
        fill="#F0F7FA"
      />
    </svg>
  </div>
);

const SNOW_PARTICLES = Array.from({ length: 26 }, (_, i) => ({
  id: i,
  left: `${(i * 3.9 + (i % 3) * 1.7) % 98}%`,
  size: i % 3 === 0 ? 14 : i % 2 === 0 ? 10 : 7,
  duration: `${8 + (i % 6) * 1.8}s`,
  delay: `${-(i * 0.7)}s`,
  opacity: 0.45 + (i % 4) * 0.14,
}));

/**
 * Full-page lightweight animated overlay (Snowfall for Christmas, Sparkles for New Year/Diwali).
 */
export const FestivalOverlay: React.FC<{
  theme: FestivalTheme;
  enabled: boolean;
}> = ({ theme, enabled }) => {
  if (!enabled || theme === 'none') return null;

  const isSnow = theme === 'christmas' || theme === 'new_year';
  const symbol = theme === 'christmas' ? '❄' : theme === 'new_year' ? '✦' : '✧';
  const colorClass =
    theme === 'christmas'
      ? 'text-sky-300'
      : theme === 'new_year'
      ? 'text-amber-400'
      : 'text-orange-400';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden select-none"
      aria-hidden="true"
    >
      {SNOW_PARTICLES.map((p) => (
        <span
          key={p.id}
          className={`absolute top-0 animate-snowfall ${colorClass}`}
          style={
            {
              left: p.left,
              fontSize: `${p.size}px`,
              opacity: isSnow ? p.opacity : 0.7,
              '--snow-duration': p.duration,
              '--snow-delay': p.delay,
            } as React.CSSProperties
          }
        >
          {symbol}
        </span>
      ))}
    </div>
  );
};
