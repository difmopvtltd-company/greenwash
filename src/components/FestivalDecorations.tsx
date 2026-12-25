import React from 'react';
import type { FestivalTheme } from '../../Backend/src/services/heroSettingsService';

/**
 * Crisp vector Santa Hat with subtle border so the white brim pops on light backgrounds.
 */
export const SantaHatIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 64 56" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 38C12 20 26 8 44 12C50 13.5 55 19 56 26C51 22 46 21 41 24C36 27 36 33 38 38H12Z"
      fill="#DC2626"
      stroke="#991B1B"
      strokeWidth="1.2"
    />
    <path
      d="M14 38C16 24 26 14 40 14C31 18 27 27 28 38H14Z"
      fill="#B91C1C"
      opacity="0.45"
    />
    <circle cx="55" cy="28" r="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
    <rect x="8" y="36" width="34" height="10" rx="5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
  </svg>
);

/**
 * Lush pine garland positioned cleanly below the fixed navbar (top-20) with twinkling lights & ornaments.
 */
export const ChristmasGarland: React.FC = () => (
  <div
    className="pointer-events-none absolute top-20 right-0 w-full max-w-[680px] h-32 overflow-visible z-30"
    aria-hidden="true"
  >
    <svg viewBox="0 0 680 130" fill="none" className="w-full h-full">
      {/* Pine boughs */}
      <path d="M90 0 Q230 50 380 20 Q530 52 680 10 L680 0 Z" fill="#14532D" />
      <path d="M130 0 Q260 40 410 14 Q550 42 680 4 L680 0 Z" fill="#166534" />
      <path d="M170 0 Q290 30 440 8 Q570 34 680 0 Z" fill="#15803D" opacity="0.85" />
      {/* Warm fairy lights */}
      <circle cx="170" cy="14" r="4.5" fill="#FACC15" className="animate-twinkle" />
      <circle cx="245" cy="28" r="4.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '0.4s' }} />
      <circle cx="330" cy="22" r="4.5" fill="#FACC15" className="animate-twinkle" style={{ animationDelay: '0.9s' }} />
      <circle cx="425" cy="24" r="4.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '1.3s' }} />
      <circle cx="520" cy="30" r="4.5" fill="#FACC15" className="animate-twinkle" style={{ animationDelay: '0.7s' }} />
      <circle cx="615" cy="18" r="4.5" fill="#FDE047" className="animate-twinkle" style={{ animationDelay: '1.1s' }} />
      {/* Hanging red & gold ornaments */}
      <line x1="210" y1="20" x2="210" y2="46" stroke="#B45309" strokeWidth="1.8" />
      <circle cx="210" cy="57" r="12" fill="#DC2626" />
      <circle cx="206" cy="53" r="3.5" fill="#FCA5A5" opacity="0.8" />

      <line x1="295" y1="24" x2="295" y2="44" stroke="#B45309" strokeWidth="1.8" />
      <circle cx="295" cy="53" r="10" fill="#F59E0B" />
      <circle cx="292" cy="50" r="3" fill="#FEF3C7" opacity="0.85" />

      <line x1="390" y1="18" x2="390" y2="48" stroke="#B45309" strokeWidth="1.8" />
      <circle cx="390" cy="59" r="12.5" fill="#DC2626" />
      <circle cx="386" cy="55" r="3.5" fill="#FCA5A5" opacity="0.8" />

      <line x1="485" y1="25" x2="485" y2="46" stroke="#B45309" strokeWidth="1.8" />
      <circle cx="485" cy="55" r="10" fill="#F59E0B" />
      <circle cx="482" cy="52" r="3" fill="#FEF3C7" opacity="0.85" />

      <line x1="580" y1="20" x2="580" y2="48" stroke="#B45309" strokeWidth="1.8" />
      <circle cx="580" cy="59" r="12" fill="#DC2626" />
      <circle cx="576" cy="55" r="3.5" fill="#FCA5A5" opacity="0.8" />
    </svg>
  </div>
);

/**
 * Bottom snowy ground with festive pine & gift boxes on the bottom-left corner.
 */
export const SnowyHeroDecor: React.FC = () => (
  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 overflow-hidden z-20" aria-hidden="true">
    <svg viewBox="0 0 1440 140" preserveAspectRatio="none" className="w-full h-full">
      <path
        d="M0,75 C260,30 520,115 760,72 C1000,30 1240,95 1440,58 L1440,140 L0,140 Z"
        fill="#E0F2FE"
        opacity="0.7"
      />
      <path
        d="M0,96 C320,62 660,120 980,82 C1200,58 1350,100 1440,80 L1440,140 L0,140 Z"
        fill="#FFFFFF"
      />
    </svg>
    {/* Bottom-left pine & gift boxes */}
    <svg viewBox="0 0 220 110" fill="none" className="hidden sm:block absolute left-0 bottom-0 w-48 h-24">
      <path d="M0 110 L0 45 Q40 65 75 110 Z" fill="#166534" />
      <path d="M0 110 L0 65 Q30 80 55 110 Z" fill="#15803D" />
      {/* Red gift box */}
      <rect x="38" y="64" width="38" height="36" rx="4" fill="#DC2626" />
      <rect x="54" y="64" width="6" height="36" fill="#FACC15" />
      <rect x="38" y="79" width="38" height="6" fill="#FACC15" />
      {/* Gold gift box */}
      <rect x="82" y="74" width="30" height="26" rx="4" fill="#F59E0B" />
      <rect x="94" y="74" width="5" height="26" fill="#DC2626" />
      <rect x="82" y="84" width="30" height="5" fill="#DC2626" />
    </svg>
  </div>
);

const SNOW_PARTICLES = Array.from({ length: 40 }, (_, i) => ({
  id: i,
  left: `${(i * 2.5 + (i % 5) * 1.1) % 98}%`,
  size: i % 3 === 0 ? 20 : i % 2 === 0 ? 15 : 11,
  duration: `${7 + (i % 5) * 1.8}s`,
  delay: `${-(i * 0.55)}s`,
  opacity: 0.65 + (i % 3) * 0.12,
}));

/**
 * Full-page visible animated overlay (Snowfall for Christmas, Sparkles for New Year/Diwali).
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
      ? 'text-sky-400 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]'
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
              opacity: isSnow ? p.opacity : 0.8,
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
