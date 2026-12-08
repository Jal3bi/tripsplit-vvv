'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Smartphone } from 'lucide-react';
import { formatMoney, fromCents } from '@/lib/format';
import type { Member, SettlementPayment, Trip, TripAnalysis } from '@/lib/types';

interface SettlementPlanCardProps {
  trip: Trip;
  analysis: TripAnalysis;
  settlements: SettlementPayment[];
  memberMap: Map<string, Member>;
  onRecordPayment: (payload: {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
  }) => Promise<void>;
}

export function SettlementPlanCard({
  trip,
  analysis,
  settlements,
  memberMap,
  onRecordPayment,
}: SettlementPlanCardProps) {
  const [recordingKey, setRecordingKey] = useState<string | null>(null);

  const isRecorded = (fromId: string, toId: string, amountCents: number) =>
    settlements.some(
      (s) =>
        s.is_paid &&
        s.from_member_id === fromId &&
        s.to_member_id === toId &&
        s.amount_cents === amountCents
    );

  return (
    <div className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Near-Minimal Settlement Plan
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Settles all balances with at most N-1 transfers and zero circular payments.
          </p>
        </div>
        {analysis.rawIouCount > analysis.simplifiedTransfers.length && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {Math.round(
              ((analysis.rawIouCount - analysis.simplifiedTransfers.length) /
                analysis.rawIouCount) *
                100
            )}
            % fewer UPI pings
          </span>
        )}
      </div>

      {analysis.rawIouCount > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="space-y-1.5 border-b border-slate-200 pb-3 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-3 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Before · Raw IOUs
              </span>
              <span className="font-mono text-xs font-extrabold text-rose-600 dark:text-rose-400">
                {analysis.rawIouCount} expense IOUs ({analysis.rawIouTransfers.length}{' '}
                pairs)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {analysis.rawIouTransfers.map((r, idx) => (
                <span
                  key={`raw-${r.fromMemberId}-${r.toMemberId}-${idx}`}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {memberMap.get(r.fromMemberId)?.name ?? 'Member'} →{' '}
                  {memberMap.get(r.toMemberId)?.name ?? 'Member'}:{' '}
                  {formatMoney(r.amountCents, trip.base_currency)}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 sm:pl-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                After · tripsplit Plan
              </span>
              <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                {analysis.simplifiedTransfers.length} transfer
                {analysis.simplifiedTransfers.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {analysis.rawIouCount > analysis.simplifiedTransfers.length
                ? `Collapsed ${analysis.rawIouCount} raw IOUs into ${
                    analysis.simplifiedTransfers.length
                  } direct transfer${
                    analysis.simplifiedTransfers.length === 1 ? '' : 's'
                  } (${
                    analysis.rawIouCount - analysis.simplifiedTransfers.length
                  } fewer awkward UPI pings).`
                : 'Already at minimal direct transfers.'}
            </p>
          </div>
        </div>
      )}

      {analysis.simplifiedTransfers.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2
            aria-hidden="true"
            className="h-5 w-5 text-emerald-600 dark:text-emerald-400"
          />
          Every member&apos;s balance is zero — nothing left to settle!
        </div>
      ) : (
        <div className="space-y-2.5">
          {analysis.simplifiedTransfers.map((t, idx) => {
            const from = memberMap.get(t.fromMemberId);
            const to = memberMap.get(t.toMemberId);
            const paid = isRecorded(t.fromMemberId, t.toMemberId, t.amountCents);
            const key = `${t.fromMemberId}-${t.toMemberId}-${t.amountCents}`;
            const amountMajor = fromCents(t.amountCents).toFixed(2);
            const upiHref =
              trip.base_currency === 'INR' && to?.upi_id
                ? `upi://pay?pa=${encodeURIComponent(to.upi_id)}&pn=${encodeURIComponent(
                    to.name
                  )}&am=${amountMajor}&cu=INR&tn=${encodeURIComponent(`tripsplit ${trip.name}`)}`
                : null;

            return (
              <div
                key={key}
                className={`flex flex-col justify-between gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center ${
                  paid
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                    {idx + 1}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      {from?.name ?? 'Member'}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      pays
                    </span>
                    <ArrowRight aria-hidden="true" className="h-4 w-4 text-slate-400" />
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {to?.name ?? 'Member'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-base font-extrabold text-slate-900 tabular-nums dark:text-white">
                    {formatMoney(t.amountCents, trip.base_currency)}
                  </span>

                  {upiHref && !paid && (
                    <a
                      href={upiHref}
                      className="no-print inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-brand-navy-deep hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                    >
                      <Smartphone aria-hidden="true" className="h-3.5 w-3.5" /> Pay UPI
                    </a>
                  )}

                  {paid ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                      <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" /> Settled
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={recordingKey === key}
                      onClick={async () => {
                        setRecordingKey(key);
                        try {
                          await onRecordPayment({
                            fromMemberId: t.fromMemberId,
                            toMemberId: t.toMemberId,
                            amountCents: t.amountCents,
                          });
                        } finally {
                          setRecordingKey(null);
                        }
                      }}
                      className="no-print rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-brand-coral dark:hover:bg-brand-coral-hover"
                    >
                      {recordingKey === key ? 'Saving...' : 'Mark Paid'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
