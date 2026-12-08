export type TravelMode =
  | 'car'
  | 'bus'
  | 'train'
  | 'flight'
  | 'bike'
  | 'walking'
  | 'none';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'exact' | 'percentage' | 'shares';
export type MemberRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'left';
export type TripStatus = 'active' | 'closed';

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  base_currency: string;
  join_code: string;
  budget_cents?: number | null;
  status: TripStatus;
  closed_at: string | null;
  version: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Member {
  id: string;
  trip_id: string;
  name: string;
  role: MemberRole;
  status: MemberStatus;
  joined_at: string; // ISO timestamp
  left_at: string | null; // ISO timestamp
  avatar_color: string;
  upi_id: string | null;
  passcode?: string | null;
  has_pin?: boolean;
  created_at: string;
}

export interface Stop {
  id: string;
  trip_id: string;
  name: string;
  order_index: number;
  travel_mode_to_next: TravelMode;
  arrival_at: string | null;
  departure_at: string | null;
  duration_hours: number | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  skipped_member_ids?: string[];
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseSplit {
  id?: string;
  expense_id?: string;
  member_id: string;
  amount_cents: number;
  is_explicit_override: boolean;
}

export interface Expense {
  id: string;
  trip_id: string;
  title: string;
  amount_cents: number;
  category: ExpenseCategory;
  expense_date: string; // ISO timestamp
  paid_by_member_id: string;
  split_type: SplitType;
  is_fixed_advance: boolean;
  notes: string | null;
  receipt_url?: string | null;
  stop_id?: string | null;
  created_by_member_id: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseWithSplits extends Expense {
  splits: ExpenseSplit[];
}

export interface SettlementPayment {
  id: string;
  trip_id: string;
  from_member_id: string;
  to_member_id: string;
  amount_cents: number;
  is_paid: boolean;
  paid_at: string;
  note: string | null;
}

export interface AuditLogRecord {
  id: string;
  trip_id: string;
  actor_name: string;
  action: 'created' | 'edited' | 'deleted' | 'joined' | 'left' | 'settled' | 'reopened';
  entity_type: 'trip' | 'stop' | 'expense' | 'member' | 'settlement';
  summary: string;
  created_at: string;
}

export interface TripBundle {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: ExpenseWithSplits[];
  settlements: SettlementPayment[];
  auditLogs?: AuditLogRecord[];
}

export interface MemberFinancialSummary {
  member: Member;
  paidCents: number;
  consumedCents: number;
  netBalanceCents: number; // > 0 means owed money; < 0 means owes money
  paidExpenseCount: number;
  participatedExpenseCount: number;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  label: string;
  amountCents: number;
  percentage: number;
  count: number;
  color: string;
}

export interface DaySpendingItem {
  date: string; // YYYY-MM-DD
  shortDate: string; // e.g. "Dec 01"
  dayLabel: string; // e.g. "Day 1 · Dec 01"
  amountCents: number;
  cumulativeCents: number;
  count: number;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string; // ISO string
  message: string;
  kind: 'trip' | 'member' | 'stop' | 'expense' | 'settlement';
}

export interface SimplifiedTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
}

export interface TripAward {
  id: string;
  title: string;
  winner: string;
  detail: string;
  icon: 'bank' | 'peak' | 'late' | 'category';
}

export interface ModeDistanceBreakdown {
  mode: TravelMode;
  label: string;
  distanceKm: number;
  co2Kg: number;
  color: string;
}

export interface CarbonFootprintSummary {
  totalDistanceKm: number;
  walkingDistanceKm: number;
  unrealisticWalkLegs: Array<{
    fromName: string;
    toName: string;
    distanceKm: number;
  }>;
  modeBreakdown: ModeDistanceBreakdown[];
  totalCo2Kg: number;
  co2PerPersonKg: number;
  carBaselineCo2Kg: number;
  savedVsCarKg: number;
  flightBaselineCo2Kg: number;
  savedVsFlightKg: number;
  legCount: number;
}

export interface BudgetBurnRateSummary {
  budgetCents: number;
  spentCents: number;
  remainingCents: number;
  percentUsed: number;
  elapsedDays: number;
  totalTripDays: number;
  dailyBurnCents: number;
  projectedDepletionDay: number | null; // null if budget lasts beyond trip end or 0 spend
  isOverBudget: boolean;
  statusLine: string;
}

export interface StopCostItem {
  stopId: string;
  stopName: string;
  amountCents: number;
  percentage: number;
  expenseCount: number;
}

export interface TripAnalysis {
  totalCostCents: number;
  perPersonAverageCents: number;
  activeMemberCount: number;
  totalMemberCount: number;
  expenseCount: number;
  fixedAdvanceTotalCents: number;
  memberSummaries: MemberFinancialSummary[];
  categoryBreakdown: CategoryBreakdownItem[];
  dayWiseTrend: DaySpendingItem[];
  simplifiedTransfers: SimplifiedTransfer[];
  rawIouTransfers: SimplifiedTransfer[];
  rawIouCount: number;
  unoptimizedTransactionCount: number;
}
