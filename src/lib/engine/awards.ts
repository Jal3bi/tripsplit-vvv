import type {
  ActivityLogEntry,
  AuditLogRecord,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripAnalysis,
  TripAward,
} from '../types';
import { formatMoney } from './parsing';

export function buildActivityLog(
  trip: Trip,
  members: Member[],
  stops: Stop[],
  expenses: ExpenseWithSplits[],
  settlements: SettlementPayment[],
  auditLogs: AuditLogRecord[] = []
): ActivityLogEntry[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const admin = members.find((m) => m.role === 'admin') ?? members[0];
  const entries: ActivityLogEntry[] = auditLogs.map((log) => ({
    id: `audit-${log.id}`,
    timestamp: log.created_at,
    message: `${log.actor_name} ${log.summary}`,
    kind:
      log.entity_type === 'trip'
        ? 'trip'
        : log.entity_type === 'member'
          ? 'member'
          : log.entity_type === 'stop'
            ? 'stop'
            : log.entity_type === 'settlement'
              ? 'settlement'
              : 'expense',
  }));

  entries.push({
    id: `trip-created-${trip.id}`,
    timestamp: trip.created_at,
    message: `${admin?.name ?? 'Admin'} created ${trip.name} (${trip.origin} → ${trip.destination})`,
    kind: 'trip',
  });

  if (trip.status === 'closed' && trip.closed_at) {
    entries.push({
      id: `trip-closed-${trip.id}`,
      timestamp: trip.closed_at,
      message: `${admin?.name ?? 'Admin'} closed the trip & finalized settlement`,
      kind: 'trip',
    });
  }

  const tripStartTs = new Date(`${trip.start_date}T00:00:00Z`).getTime();
  for (const m of members) {
    if (m.id === admin?.id) continue;
    const joinedTs = new Date(m.joined_at).getTime();
    const dayNum = Math.floor((joinedTs - tripStartTs) / (1000 * 60 * 60 * 24)) + 1;
    entries.push({
      id: `member-join-${m.id}`,
      timestamp: m.joined_at,
      message: `${m.name} joined the trip${dayNum > 1 ? ` on Day ${dayNum}` : ''}`,
      kind: 'member',
    });
    if (m.status === 'left' && m.left_at) {
      entries.push({
        id: `member-left-${m.id}`,
        timestamp: m.left_at,
        message: `${m.name} left the trip`,
        kind: 'member',
      });
    }
  }

  for (const s of stops) {
    if (s.created_at !== trip.created_at) {
      entries.push({
        id: `stop-${s.id}`,
        timestamp: s.updated_at || s.created_at,
        message: `Route stop "${s.name}" added/updated`,
        kind: 'stop',
      });
    }
  }

  for (const e of expenses) {
    const hasAudit = auditLogs.some(
      (a) =>
        a.entity_type === 'expense' &&
        a.action === 'created' &&
        a.summary.includes(e.title)
    );
    if (!hasAudit) {
      const payer = memberMap.get(e.paid_by_member_id);
      entries.push({
        id: `exp-${e.id}`,
        timestamp: e.created_at || e.expense_date,
        message: `${payer?.name ?? 'Member'} added ${e.title} ${formatMoney(e.amount_cents, trip.base_currency)}`,
        kind: 'expense',
      });
    }
  }

  for (const st of settlements) {
    const from = memberMap.get(st.from_member_id);
    const to = memberMap.get(st.to_member_id);
    entries.push({
      id: `settle-${st.id}`,
      timestamp: st.paid_at,
      message: `${from?.name ?? 'Member'} paid ${to?.name ?? 'Member'} ${formatMoney(st.amount_cents, trip.base_currency)}`,
      kind: 'settlement',
    });
  }

  return entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function computeTripAwards(
  trip: Trip,
  members: Member[],
  analysis: TripAnalysis
): TripAward[] {
  const awards: TripAward[] = [];

  const topPayer = [...analysis.memberSummaries].sort(
    (a, b) => b.paidCents - a.paidCents
  )[0];
  if (topPayer && topPayer.paidCents > 0) {
    awards.push({
      id: 'bank',
      title: 'The Bank',
      winner: topPayer.member.name,
      detail: `Paid ${formatMoney(topPayer.paidCents, trip.base_currency)} upfront`,
      icon: 'bank',
    });
  }

  const peakDay = [...analysis.dayWiseTrend].sort(
    (a, b) => b.amountCents - a.amountCents
  )[0];
  if (peakDay && peakDay.amountCents > 0) {
    awards.push({
      id: 'peak',
      title: 'Most Expensive Day',
      winner: peakDay.dayLabel,
      detail: `${formatMoney(peakDay.amountCents, trip.base_currency)} spent`,
      icon: 'peak',
    });
  }

  const tripStartTs = new Date(`${trip.start_date}T00:00:00Z`).getTime();
  const latestJoiner = [...members].sort(
    (a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime()
  )[0];
  if (latestJoiner) {
    const diffDays =
      Math.floor(
        (new Date(latestJoiner.joined_at).getTime() - tripStartTs) /
          (1000 * 60 * 60 * 24)
      ) + 1;
    if (diffDays > 1) {
      awards.push({
        id: 'late',
        title: 'Fashionably Late VIP',
        winner: latestJoiner.name,
        detail: `Joined on Day ${diffDays}`,
        icon: 'late',
      });
    } else {
      const topConsumed = [...analysis.memberSummaries].sort(
        (a, b) => b.participatedExpenseCount - a.participatedExpenseCount
      )[0];
      if (topConsumed) {
        awards.push({
          id: 'late',
          title: 'Day-One Squad',
          winner: topConsumed.member.name,
          detail: `Joined ${topConsumed.participatedExpenseCount} splits`,
          icon: 'late',
        });
      }
    }
  }

  const topCat = analysis.categoryBreakdown.find((c) => c.amountCents > 0);
  if (topCat) {
    awards.push({
      id: 'category',
      title: 'Top Category',
      winner: topCat.label,
      detail: `${Math.round(topCat.percentage)}% of trip spend`,
      icon: 'category',
    });
  }

  return awards;
}
