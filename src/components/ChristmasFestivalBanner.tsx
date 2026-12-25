import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, X, ArrowRight, Gift } from 'lucide-react';

/**
 * Festive Christmas poster banner displayed on the homepage for December 25.
 * Uses flat tinted surfaces with zero drop shadows or heavy borders.
 */
export const ChristmasFestivalBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="max-w-7xl mx-auto px-6 mb-8">
      <div className="relative overflow-hidden rounded-3xl bg-[#FDF2F2] p-6 sm:p-8 flex flex-col lg:flex-row items-center justify-between gap-6">
        {/* Decorative Snowflake & Pine Accents */}
        <svg
          className="hidden md:block absolute right-12 top-3 w-24 h-24 text-emerald-700/10 pointer-events-none"
          viewBox="0 0 100 100"
          fill="currentColor"
          aria-hidden="true"
        >
          <polygon points="50,8 26,45 40,45 20,76 80,76 60,45 74,45" />
          <rect x="44" y="76" width="12" height="16" rx="2" />
        </svg>

        <div className="flex items-start sm:items-center gap-4 sm:gap-5 relative z-10">
          <div className="w-14 h-14 shrink-0 rounded-2xl bg-[#B91C1C] text-white flex items-center justify-center">
            <Gift size={26} />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DCFCE7] text-[#166534] text-[10px] font-black uppercase tracking-wider mb-2">
              <Sparkles size={12} />
              <span>Merry Christmas • Dec 25 Special</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Festive Freshness for Your Holiday Wardrobe
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl">
              Celebrate Christmas with spotless party wear, winter coats, and express doorstep pickup from Green Wash Co.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 relative z-10 w-full sm:w-auto justify-end">
          <Link
            to="/customer/login"
            className="inline-flex items-center gap-2 bg-[#166534] hover:bg-[#14532D] text-white px-5 py-3 rounded-xl text-xs font-bold transition-colors"
          >
            <span>Book Christmas Pickup</span>
            <ArrowRight size={14} />
          </Link>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss Christmas banner"
            className="p-2.5 rounded-xl bg-white/80 hover:bg-white text-slate-500 hover:text-slate-800 transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
