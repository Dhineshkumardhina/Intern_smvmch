import React, { useState } from 'react';
import { WifiOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { AppLogo } from './AppLogo';

interface OfflinePageProps {
  onRetry: () => Promise<boolean>;
}

export const OfflinePage: React.FC<OfflinePageProps> = ({ onRetry }) => {
  const [checking, setChecking] = useState(false);
  const [stillOfflineMsg, setStillOfflineMsg] = useState(false);

  const handleRetry = async () => {
    setChecking(true);
    setStillOfflineMsg(false);
    try {
      const online = await onRetry();
      if (!online) {
        setStillOfflineMsg(true);
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed inset-0 z-[100] bg-neutral-50 flex flex-col items-center justify-center p-5 text-center"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-neutral-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="flex justify-center">
          <AppLogo size="md" showText={true} subText="" clickable={false} />
        </div>

        <div className="w-16 h-16 rounded-2xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto">
          <WifiOff className="w-8 h-8 text-[#3A4482]" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-neutral-900">You&apos;re Offline</h1>
          <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
            No internet connection detected. Please check your Wi-Fi or mobile data to reconnect to{' '}
            <strong className="text-neutral-900">InternPulse — SMVMCH</strong>.
          </p>
        </div>

        {stillOfflineMsg && (
          <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
            Still offline. Please turn on internet access and try again.
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleRetry()}
          disabled={checking}
          className="w-full py-2.5 px-4 rounded-xl bg-[#3A4482] hover:bg-[#2D3566] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking Connection...' : 'Try Again'}</span>
        </button>

        <div className="pt-3 border-t border-neutral-100 flex items-center justify-center gap-1.5 text-[11px] text-neutral-500">
          <ShieldCheck className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          <span>Your session is safe and will resume automatically once back online.</span>
        </div>
      </div>
    </div>
  );
};
