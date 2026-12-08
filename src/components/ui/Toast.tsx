'use client';

import { Sparkles } from 'lucide-react';

interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  return (
    <div aria-live="polite" role="status">
      {message && (
        <div className="no-print fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-brand-navy px-4 py-2.5 text-xs font-semibold text-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-brand-orange" />
          <span>{message}</span>
        </div>
      )}
    </div>
  );
}
