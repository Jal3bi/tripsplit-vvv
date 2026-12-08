'use client';

import { memo, useMemo } from 'react';
import {
  buildActivityLog,
  computeBudgetBurnRate,
  computeCarbonFootprint,
  computeCostPerStop,
  computeTripAwards,
} from '@/lib/tripsplit-engine';
import type {
  AuditLogRecord,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripAnalysis,
} from '@/lib/types';
import { BudgetBurnCard } from './settlement/BudgetBurnCard';
import { ExportActions } from './settlement/ExportActions';
import { SettlementCharts } from './settlement/SettlementCharts';
import { SettlementPlanCard } from './settlement/SettlementPlanCard';
import { TripAwardsAndActivity } from './settlement/TripAwardsAndActivity';

interface SettlementTabProps {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: ExpenseWithSplits[];
  settlements: SettlementPayment[];
  auditLogs?: AuditLogRecord[];
  analysis: TripAnalysis;
  actingMember: Member | null;
  onToggleTripStatus: (nextStatus: 'active' | 'closed') => Promise<void>;
  onUpdateBudget: (budgetCents: number | null) => Promise<void>;
  onRecordPayment: (payload: {
    fromMemberId: string;
    toMemberId: string;
    amountCents: number;
  }) => Promise<void>;
}

export const SettlementTab = memo(function SettlementTab({
  trip,
  members,
  stops,
  expenses,
  settlements,
  auditLogs = [],
  analysis,
  actingMember,
  onToggleTripStatus,
  onUpdateBudget,
  onRecordPayment,
}: SettlementTabProps) {
  const isAdmin = actingMember?.role === 'admin';
  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const burnRate = useMemo(
    () => computeBudgetBurnRate(trip, analysis.totalCostCents, expenses),
    [trip, analysis.totalCostCents, expenses]
  );
  const costPerStop = useMemo(
    () => computeCostPerStop(stops, expenses, analysis.totalCostCents),
    [stops, expenses, analysis.totalCostCents]
  );
  const awards = useMemo(
    () => computeTripAwards(trip, members, analysis),
    [trip, members, analysis]
  );
  const carbon = useMemo(
    () => computeCarbonFootprint(stops, members.length),
    [stops, members.length]
  );
  const activityLog = useMemo(
    () => buildActivityLog(trip, members, stops, expenses, settlements, auditLogs),
    [trip, members, stops, expenses, settlements, auditLogs]
  );

  return (
    <div className="space-y-6">
      <ExportActions
        trip={trip}
        expenses={expenses}
        analysis={analysis}
        awards={awards}
        memberMap={memberMap}
        isAdmin={isAdmin}
        onToggleTripStatus={onToggleTripStatus}
      />

      <BudgetBurnCard
        trip={trip}
        burnRate={burnRate}
        isAdmin={isAdmin}
        onUpdateBudget={onUpdateBudget}
      />

      <SettlementCharts trip={trip} analysis={analysis} costPerStop={costPerStop} />

      <SettlementPlanCard
        trip={trip}
        analysis={analysis}
        settlements={settlements}
        memberMap={memberMap}
        onRecordPayment={onRecordPayment}
      />

      <TripAwardsAndActivity
        awards={awards}
        carbon={carbon}
        activityLog={activityLog}
      />
    </div>
  );
});
