import type {
  AuditLogRecord,
  ExpenseCategory,
  ExpenseWithSplits,
  Member,
  MemberRole,
  SettlementPayment,
  SplitType,
  Stop,
  TravelMode,
  Trip,
  TripBundle,
} from '../types';

export interface CreateTripInput {
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  creatorName: string;
  creatorUpiId?: string;
  creatorPasscode?: string;
  travelMode?: TravelMode;
  budgetCents?: number | null;
}

export interface AddMemberInput {
  tripId: string;
  name: string;
  role?: MemberRole;
  joinedAtIso?: string;
  upiId?: string;
  passcode?: string;
  existingCount?: number;
  actorName?: string;
}

export interface UpdateMemberInput {
  tripId: string;
  memberId: string;
  memberName?: string;
  actorName?: string;
  status: 'active' | 'left';
  leftAtIso?: string | null;
  joinedAtIso?: string;
  role?: MemberRole;
}

export interface UpsertStopInput {
  tripId: string;
  stopId?: string;
  name: string;
  insertAfterStopId?: string | null;
  insertAtStart?: boolean;
  travelModeToNext: TravelMode;
  arrivalAt: string | null;
  departureAt: string | null;
  durationHours: number | null;
  notes: string | null;
  existingStops: Stop[];
  expectedVersion?: number;
  actorName?: string;
}

export interface UpdateLegModeInput {
  tripId: string;
  stopId: string;
  travelMode: TravelMode;
}

export interface ToggleSkipStopInput {
  tripId: string;
  stopId: string;
  stopName: string;
  memberId: string;
  memberName: string;
  currentlySkipped: boolean;
  existingSkippedIds: string[];
}

export interface SaveExpenseInput {
  tripId: string;
  expenseId?: string;
  title: string;
  amountCents: number;
  category: ExpenseCategory;
  expenseDateIso: string;
  paidByMemberId: string;
  splitType: SplitType;
  isFixedAdvance: boolean;
  notes: string | null;
  receiptUrl?: string | null;
  stopId?: string | null;
  createdByMemberId: string | null;
  expectedVersion?: number;
  actorName?: string;
  currencyCode?: string;
  previousTitle?: string;
  previousAmountCents?: number;
  splits: Array<{
    memberId: string;
    amountCents: number;
    isExplicitOverride: boolean;
  }>;
}

export interface RecordSettlementInput {
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountCents: number;
  note?: string;
}

export interface TripRepositoryAdapter {
  logAuditEvent(record: AuditLogRecord): Promise<void>;
  listRecentTrips(): Promise<Trip[]>;
  getOrSeedDemoTrip(): Promise<TripBundle>;
  createPreparedTrip(
    bundle: TripBundle,
    stops: Stop[],
    creator: Member
  ): Promise<TripBundle>;
  findTripByJoinCode(cleanCode: string): Promise<Trip | null>;
  fetchTripBundle(tripId: string): Promise<TripBundle | null>;
  verifyMemberSeatPin(
    tripId: string,
    memberId: string,
    hashedPin: string
  ): Promise<boolean>;
  addMemberToTrip(member: Member, input: AddMemberInput): Promise<Member>;
  updateMemberStatus(input: UpdateMemberInput): Promise<void>;
  updateStop(updatedStop: Stop, expectedVersion?: number): Promise<Stop>;
  insertStop(newStop: Stop, prevStopToPromote: Stop | null): Promise<Stop>;
  updateLegTravelMode(input: UpdateLegModeInput): Promise<void>;
  toggleMemberSkipStop(
    input: ToggleSkipStopInput,
    nextSkipped: string[]
  ): Promise<string[]>;
  reorderStops(tripId: string, orderedStopIds: string[]): Promise<void>;
  deleteStop(tripId: string, stopId: string): Promise<void>;
  saveExpense(
    record: ExpenseWithSplits,
    input: SaveExpenseInput
  ): Promise<ExpenseWithSplits>;
  deleteExpense(tripId: string, expenseId: string): Promise<void>;
  setTripClosedStatus(tripId: string, status: 'active' | 'closed'): Promise<void>;
  updateTripBudget(tripId: string, budgetCents: number | null): Promise<void>;
  recordSettlementPayment(payment: SettlementPayment): Promise<SettlementPayment>;
  resetDemoTrip(): Promise<TripBundle>;
  subscribeToTripUpdates(
    tripId: string,
    onRemoteChange: (source: string) => void
  ): () => void;
}
