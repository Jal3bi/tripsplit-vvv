'use client';

import { ShieldAlert } from 'lucide-react';
import { formatMoney, formatShortDate } from '@/lib/format';
import type { Member, SplitType, Stop } from '@/lib/types';

interface SplitMemberRowProps {
  member: Member;
  paidById: string;
  splitType: SplitType;
  baseCurrency: string;
  currencySymbol: string;
  selectedStopObj: Stop | null;
  elig: { eligible: boolean; reason: string };
  isAdmin: boolean;
  isOverridden: boolean;
  isChecked: boolean;
  equalAmount?: number;
  exactValue: string;
  percentValue: string;
  percentAmount?: number;
  shareValue: string;
  shareAmount?: number;
  onToggleMember: (id: string) => void;
  onToggleOverride: (id: string) => void;
  onChangeExact: (id: string, val: string) => void;
  onChangePercent: (id: string, val: string) => void;
  onChangeShare: (id: string, val: string) => void;
}

function SplitMemberRow({
  member,
  paidById,
  splitType,
  baseCurrency,
  currencySymbol,
  selectedStopObj,
  elig,
  isAdmin,
  isOverridden,
  isChecked,
  equalAmount,
  exactValue,
  percentValue,
  percentAmount,
  shareValue,
  shareAmount,
  onToggleMember,
  onToggleOverride,
  onChangeExact,
  onChangePercent,
  onChangeShare,
}: SplitMemberRowProps) {
  const lockedOut = !elig.eligible && !isOverridden;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${
        lockedOut ? 'bg-slate-50/80 dark:bg-slate-800/40' : 'bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <input
          type="checkbox"
          aria-label={`Include ${member.name} in split`}
          checked={isChecked}
          disabled={lockedOut}
          onChange={() => onToggleMember(member.id)}
          className="h-4 w-4 rounded border-slate-300 text-brand-coral focus:ring-brand-coral disabled:opacity-40"
        />
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-xs font-semibold ${
                lockedOut ? 'text-slate-400' : 'text-slate-800 dark:text-slate-200'
              }`}
            >
              {member.name}
            </span>
            {member.id === paidById && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                Payer
              </span>
            )}
            {elig.reason === 'late_joiner' && (
              <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                Joined {formatShortDate(member.joined_at)} — excluded
              </span>
            )}
            {elig.reason === 'left_early' && (
              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                Left {member.left_at ? formatShortDate(member.left_at) : ''} — excluded
              </span>
            )}
            {elig.reason === 'skipped_stop' && (
              <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                Skipped {selectedStopObj?.name ?? 'stop'} — excluded
              </span>
            )}
          </div>

          {!elig.eligible && (
            <div className="mt-0.5">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => onToggleOverride(member.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-coral hover:underline"
                >
                  <ShieldAlert aria-hidden="true" className="h-3 w-3" />
                  {isOverridden
                    ? 'Remove Admin Override'
                    : 'Admin Override: Include anyway'}
                </button>
              ) : (
                <span className="text-[10px] text-slate-400">
                  Only Trip Admin can override date eligibility
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {splitType === 'equal' && (
        <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
          {isChecked && equalAmount !== undefined
            ? formatMoney(equalAmount, baseCurrency)
            : '—'}
        </span>
      )}

      {splitType === 'exact' && (
        <div className="flex items-center gap-1">
          <span className="text-xs text-slate-400">{currencySymbol}</span>
          <input
            type="number"
            aria-label={`Exact split for ${member.name}`}
            step="0.01"
            min="0"
            disabled={!isChecked}
            value={exactValue}
            onChange={(e) => onChangeExact(member.id, e.target.value)}
            placeholder="0.00"
            className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-brand-coral disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:disabled:bg-slate-800/40"
          />
        </div>
      )}

      {splitType === 'percentage' && (
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {isChecked && percentAmount !== undefined
              ? formatMoney(percentAmount, baseCurrency)
              : '—'}
          </span>
          <div className="flex items-center gap-1">
            <input
              type="number"
              aria-label={`Percentage split for ${member.name}`}
              step="0.1"
              min="0"
              max="100"
              disabled={!isChecked}
              value={percentValue}
              onChange={(e) => onChangePercent(member.id, e.target.value)}
              placeholder="0"
              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-brand-coral disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-xs text-slate-400">%</span>
          </div>
        </div>
      )}

      {splitType === 'shares' && (
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {isChecked && shareAmount !== undefined
              ? formatMoney(shareAmount, baseCurrency)
              : '—'}
          </span>
          <div className="flex items-center gap-1">
            <input
              type="number"
              aria-label={`Shares count for ${member.name}`}
              step="0.5"
              min="0"
              disabled={!isChecked}
              value={shareValue}
              onChange={(e) => onChangeShare(member.id, e.target.value)}
              placeholder="1"
              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 outline-none focus:border-brand-coral disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-xs text-slate-400">×</span>
          </div>
        </div>
      )}
    </div>
  );
}

interface SplitEditorProps {
  members: Member[];
  paidById: string;
  splitType: SplitType;
  totalCents: number;
  baseCurrency: string;
  currencySymbol: string;
  selectedStopObj: Stop | null;
  eligibilityByMember: Map<string, { eligible: boolean; reason: string }>;
  isAdmin: boolean;
  selectedIds: string[];
  overriddenIds: string[];
  exactInputs: Record<string, string>;
  percentInputs: Record<string, string>;
  shareInputs: Record<string, string>;
  equalPreview: Record<string, number>;
  exactValidation: { valid: boolean; sumCents: number; diffCents: number };
  percentValidation: {
    valid: boolean;
    totalPercent: number;
    splits: Record<string, number>;
  };
  sharesValidation: { splits: Record<string, number> };
  onChangeSplitType: (mode: SplitType) => void;
  onToggleMember: (id: string) => void;
  onToggleOverride: (id: string) => void;
  onChangeExact: (id: string, val: string) => void;
  onChangePercent: (id: string, val: string) => void;
  onChangeShare: (id: string, val: string) => void;
}

const SPLIT_MODES: Array<{ key: SplitType; label: string }> = [
  { key: 'equal', label: 'Equal' },
  { key: 'exact', label: 'Exact' },
  { key: 'percentage', label: '%' },
  { key: 'shares', label: 'Shares' },
];

export function SplitEditor(props: SplitEditorProps) {
  const {
    members,
    splitType,
    totalCents,
    baseCurrency,
    exactValidation,
    percentValidation,
    onChangeSplitType,
  } = props;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Split Among Members
        </span>
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
          {SPLIT_MODES.map((mode) => (
            <button
              key={mode.key}
              type="button"
              onClick={() => onChangeSplitType(mode.key)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                splitType === mode.key
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {members.map((m) => (
          <SplitMemberRow
            key={m.id}
            member={m}
            paidById={props.paidById}
            splitType={splitType}
            baseCurrency={baseCurrency}
            currencySymbol={props.currencySymbol}
            selectedStopObj={props.selectedStopObj}
            elig={
              props.eligibilityByMember.get(m.id) ?? { eligible: true, reason: 'active' }
            }
            isAdmin={Boolean(props.isAdmin)}
            isOverridden={props.overriddenIds.includes(m.id)}
            isChecked={props.selectedIds.includes(m.id)}
            equalAmount={props.equalPreview[m.id]}
            exactValue={props.exactInputs[m.id] ?? ''}
            percentValue={props.percentInputs[m.id] ?? ''}
            percentAmount={props.percentValidation.splits[m.id]}
            shareValue={props.shareInputs[m.id] ?? '1'}
            shareAmount={props.sharesValidation.splits[m.id]}
            onToggleMember={props.onToggleMember}
            onToggleOverride={props.onToggleOverride}
            onChangeExact={props.onChangeExact}
            onChangePercent={props.onChangePercent}
            onChangeShare={props.onChangeShare}
          />
        ))}
      </div>

      {splitType === 'exact' && totalCents > 0 && (
        <div
          className={`mt-2 flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold ${
            exactValidation.valid
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-orange-50 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
          }`}
        >
          <span>
            Entered: {formatMoney(exactValidation.sumCents, baseCurrency)} /{' '}
            {formatMoney(totalCents, baseCurrency)}
          </span>
          <span>
            {exactValidation.valid
              ? 'Exact match'
              : `${formatMoney(Math.abs(exactValidation.diffCents), baseCurrency)} ${
                  exactValidation.diffCents > 0 ? 'remaining' : 'over'
                }`}
          </span>
        </div>
      )}

      {splitType === 'percentage' && (
        <div
          className={`mt-2 flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold ${
            percentValidation.valid
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-orange-50 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
          }`}
        >
          <span>Total percentage: {percentValidation.totalPercent}% / 100%</span>
          <span>{percentValidation.valid ? 'Ready to split' : 'Must equal 100%'}</span>
        </div>
      )}
    </div>
  );
}
