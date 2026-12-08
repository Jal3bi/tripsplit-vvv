'use client';

import { Camera, X } from 'lucide-react';

interface ReceiptUploaderProps {
  receiptUrl: string | null;
  compressing: boolean;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
}

export function ReceiptUploader({
  receiptUrl,
  compressing,
  onUpload,
  onClear,
}: ReceiptUploaderProps) {
  return (
    <>
      <div>
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          Receipt Photo (Optional)
        </label>
        <div className="mt-1 flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
            <Camera aria-hidden="true" className="h-3.5 w-3.5 text-brand-coral" />
            {compressing ? 'Compressing...' : receiptUrl ? 'Replace Photo' : 'Attach Receipt'}
            <input
              type="file"
              accept="image/*"
              onChange={onUpload}
              className="hidden"
            />
          </label>
          {receiptUrl && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg p-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60"
              title="Remove receipt"
              aria-label="Remove attached receipt photo"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {receiptUrl && (
        <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-800/50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={receiptUrl}
            alt="Receipt preview"
            className="max-h-36 w-full rounded-lg object-contain"
          />
        </div>
      )}
    </>
  );
}
