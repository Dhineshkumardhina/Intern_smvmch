import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

declare const __APP_VERSION__: string;
declare const __APP_BUILD_ID__: string;

interface VersionManifest {
  version: string;
  buildId: string;
  releasedAt: string;
}

export const UpdateBanner: React.FC = () => {
  const [updateAvailable, setUpdateAvailable] = useState<VersionManifest | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const isDev = Boolean((import.meta as any).env?.DEV);
    if (typeof window === 'undefined' || isDev) return;

    const currentBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';
    const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
    if (!currentBuildId) return;

    const checkForUpdate = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data: VersionManifest = await res.json();
        if (data?.buildId && (data.buildId !== currentBuildId || data.version !== currentVersion)) {
          setUpdateAvailable(data);
        }
      } catch {
        // Ignore offline/network errors
      }
    };

    checkForUpdate();
    const interval = setInterval(checkForUpdate, 60_000);
    window.addEventListener('focus', checkForUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkForUpdate);
    };
  }, []);

  if (!updateAvailable || dismissed) return null;

  return (
    <div className="bg-[#3A4482] text-white text-xs px-4 py-2.5 flex items-center justify-between gap-3 z-50">
      <div className="flex items-center space-x-2">
        <span className="inline-block w-2 h-2 rounded-full bg-[#DBA328] shrink-0" />
        <span>
          New update available (<strong>v{updateAvailable.version}</strong>). Refresh to load the latest version.
        </span>
      </div>
      <div className="flex items-center space-x-2 shrink-0">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-3 py-1 rounded-md bg-[#DBA328] hover:bg-[#c59120] text-neutral-950 font-semibold inline-flex items-center space-x-1"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Refresh Now</span>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update notice"
          className="p-1 text-white/70 hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
