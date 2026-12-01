import React from 'react';
import { AppLogo } from './AppLogo';

interface LogoLoaderProps {
  message?: string;
  inline?: boolean;
  fadingOut?: boolean;
}

/**
 * Branded InternPulse logo loading screen and workspace transition loader.
 */
export const LogoLoader: React.FC<LogoLoaderProps> = ({
  inline = false,
  fadingOut = false,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        inline
          ? 'py-16 px-4 flex flex-col items-center justify-center'
          : `fixed inset-0 z-[2000] min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center px-6 transition-opacity duration-300 ${
              fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`
      }
    >
      <div className="flex flex-col items-center text-center max-w-xs w-full animate-internpulse-logo">
        {/* Animated Halo + Brand Logo */}
        <div className="relative flex items-center justify-center mb-5">
          <span
            aria-hidden="true"
            className="absolute w-24 h-24 rounded-3xl border-2 border-[#3A4482]/30 animate-internpulse-ring"
          />
          <span
            aria-hidden="true"
            className="absolute w-20 h-20 rounded-2xl bg-[#DBA328]/15 animate-pulse"
          />
          <div className="relative z-10 p-3 rounded-2xl bg-white border border-neutral-200/80 shadow-sm">
            <AppLogo size="lg" showText={false} />
          </div>
        </div>

        {/* Brand Wordmark */}
        <div className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-none">
          <span className="text-[#3A4482]">Intern</span>
          <span className="text-[#DBA328]">Pulse</span>
        </div>
        <p className="text-[11px] sm:text-xs text-neutral-500 font-medium mt-1.5">
          Sri Manakula Vinayagar Medical College &amp; Hospital
        </p>
      </div>
    </div>
  );
};
