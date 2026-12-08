'use client';

import { MapPin, Zap } from 'lucide-react';
import {
  CATEGORY_META,
  formatMoney,
  parseQuickExpenseInput,
} from '@/lib/tripsplit-engine';
import type { Member, Stop } from '@/lib/types';

type ParsedQuick = NonNullable<ReturnType<typeof parseQuickExpenseInput>>;

interface QuickAddBarProps {
  quickInput: string;
  onChangeInput: (val: string) => void;
  parsedQuick: ParsedQuick | null;
  quickSaving: boolean;
  baseCurrency: string;
  memberMap: Map<string, Member>;
  stopMap: Map<string, Stop>;
  onSubmit: (e: React.FormEvent) => void;
  onCustomize: () => void;
}

export function QuickAddBar({
  quickInput,
  onChangeInput,
  parsedQuick,
  quickSaving,
  baseCurrency,
  memberMap,
  stopMap,
  onSubmit,
  onCustomize,
}: QuickAddBarProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
          <Zap aria-hidden="true" className="h-4 w-4 shrink-0 text-brand-orange" />
          <input
            type="text"
            aria-label="Quick-type expense bar"
            value={quickInput}
            onChange={(e) => onChangeInput(e.target.value)}
            placeholder='Quick-Type: e.g. "Dinner 2400 Riya" or "Scooter 1200 Karan Pushkar"'
            className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
          />
        </div>
        {parsedQuick && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCustomize}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Edit Split
            </button>
            <button
              type="submit"
              disabled={quickSaving}
              className="rounded-lg bg-brand-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-navy-hover disabled:opacity-50 dark:bg-brand-coral dark:hover:bg-brand-coral-hover"
            >
              {quickSaving ? 'Adding...' : 'Quick Add'}
            </button>
          </div>
        )}
      </div>

      {parsedQuick && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white">Parsed:</span>
          <span>{parsedQuick.title}</span>
          <span>·</span>
          <span className="font-mono font-bold text-brand-coral">
            {formatMoney(parsedQuick.amountCents, baseCurrency)}
          </span>
          <span>·</span>
          <span>
            Paid by{' '}
            <strong>{memberMap.get(parsedQuick.paidByMemberId)?.name ?? 'Member'}</strong>
          </span>
          <span>·</span>
          <span>{CATEGORY_META[parsedQuick.category].label}</span>
          {parsedQuick.stopId && (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5 font-medium">
                <MapPin aria-hidden="true" className="h-3 w-3 text-brand-coral" />
                {stopMap.get(parsedQuick.stopId)?.name}
              </span>
            </>
          )}
        </div>
      )}
    </form>
  );
}
