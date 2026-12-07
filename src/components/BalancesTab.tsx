'use client';

import { ArrowRight, CheckCircle2, Scale, TrendingDown, TrendingUp } from 'lucide-react';
import { formatMoney } from '@/lib/tripsplit-engine';
import type { Member, Trip, TripAnalysis } from '@/lib/types';

interface BalancesTabProps {
  trip: Trip;
  members: Member[];
  analysis: TripAnalysis;
}

export function BalancesTab({ trip, members, analysis }: BalancesTabProps) {
  const memberMap = new Map(members.map((m) => [m.id, m]));

  return (
    <div className="space-y-6">
      {/* Running Net Balances Grid */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Live Running Member Balances
            </h2>
            <p className="text-xs text-slate-500">
              Updates instantaneously as expenses, late joiners, or splits change.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            <Scale className="h-3.5 w-3.5 text-blue-600" />
            Sum of Net Balances = {formatMoney(0, trip.base_currency)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {analysis.memberSummaries.map((item) => {
            const isCreditor = item.netBalanceCents > 0;
            const isDebtor = item.netBalanceCents < 0;

            return (
              <div
                key={item.member.id}
                className={`rounded-2xl border p-4 transition ${
                  isCreditor
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : isDebtor
                      ? 'border-rose-200 bg-rose-50/40'
                      : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
                      style={{ backgroundColor: item.member.avatar_color }}
                    >
                      {item.member.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">
                          {item.member.name}
                        </span>
                        {item.member.status === 'left' && (
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            Left
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        Joined{' '}
                        {new Date(item.member.joined_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div
                      className={`inline-flex items-center gap-1 font-mono text-base font-extrabold tabular-nums ${
                        isCreditor
                          ? 'text-emerald-700'
                          : isDebtor
                            ? 'text-rose-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {isCreditor && <TrendingUp className="h-4 w-4" />}
                      {isDebtor && <TrendingDown className="h-4 w-4" />}
                      {isCreditor ? '+' : ''}
                      {formatMoney(item.netBalanceCents, trip.base_currency)}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {isCreditor ? 'Is owed' : isDebtor ? 'Owes' : 'Settled'}
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-2.5 text-xs">
                  <div>
                    <span className="text-slate-500">Paid upfront</span>
                    <div className="font-mono font-semibold text-slate-800 tabular-nums">
                      {formatMoney(item.paidCents, trip.base_currency)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500">Actual share</span>
                    <div className="font-mono font-semibold text-slate-800 tabular-nums">
                      {formatMoney(item.consumedCents, trip.base_currency)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Simplified Settlement Preview */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Live Debt Simplification Preview
            </h3>
            <p className="text-xs text-slate-500">
              Circular debts (A→B→C→A) and multi-expense overlaps are collapsed into the
              minimum transfers needed right now.
            </p>
          </div>
          {analysis.unoptimizedTransactionCount > analysis.simplifiedTransfers.length && (
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              {analysis.unoptimizedTransactionCount} raw pairs →{' '}
              {analysis.simplifiedTransfers.length} transfers
            </span>
          )}
        </div>

        {analysis.simplifiedTransfers.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            All members are completely settled up! Zero transfers needed.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {analysis.simplifiedTransfers.map((t, i) => {
              const from = memberMap.get(t.fromMemberId);
              const to = memberMap.get(t.toMemberId);
              return (
                <div
                  key={`${t.fromMemberId}-${t.toMemberId}-${i}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <span className="text-rose-700">{from?.name ?? 'Member'}</span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <span className="text-emerald-700">{to?.name ?? 'Member'}</span>
                  </div>
                  <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatMoney(t.amountCents, trip.base_currency)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
