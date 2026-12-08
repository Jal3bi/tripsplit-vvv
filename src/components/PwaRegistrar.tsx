'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function PwaRegistrar() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    setOffline(!window.navigator.onLine);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);

    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // ignore SW registration failures on unsupported contexts
      });
    }

    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-full border border-orange-300 bg-orange-50 px-3.5 py-1.5 text-xs font-semibold text-orange-900 shadow-lg dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200">
      <WifiOff className="h-3.5 w-3.5 text-brand-orange" />
      Offline — viewing cached trip (reconnect to sync changes)
    </div>
  );
}
