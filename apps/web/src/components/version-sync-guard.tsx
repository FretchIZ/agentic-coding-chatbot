'use client';

import { useEffect, useState } from 'react';

const CLIENT_VERSION = process.env.NEXT_PUBLIC_DEPLOY_VERSION || 'local-dev';

/**
 * Prevents frontend-backend mismatches after simultaneous Vercel deployments
 * by checking GET /api/version when the tab regains focus.
 */
export default function VersionSyncGuard() {
  const [serverVersion, setServerVersion] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const checkVersion = async () => {
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (
          active &&
          data.version &&
          CLIENT_VERSION !== 'local-dev' &&
          data.version !== CLIENT_VERSION
        ) {
          setServerVersion(data.version);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const onFocus = () => {
      if (document.visibilityState === 'visible') checkVersion();
    };

    document.addEventListener('visibilitychange', onFocus);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  if (!serverVersion) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-xs shadow-lg">
      <span>
        New Nesteir deployment detected (<code>{serverVersion}</code>). Sync to prevent client-server mismatch.
      </span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-lg bg-primary px-2.5 py-1 font-medium text-primary-foreground"
      >
        Sync Now
      </button>
    </div>
  );
}
