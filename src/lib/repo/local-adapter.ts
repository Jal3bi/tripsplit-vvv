import { buildRajasthanDemoBundle } from '../demo-seed';
import type {
  AuditLogRecord,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  TravelMode,
  Trip,
  TripBundle,
} from '../types';
import type {
  AddMemberInput,
  SaveExpenseInput,
  ToggleSkipStopInput,
  TripRepositoryAdapter,
  UpdateLegModeInput,
  UpdateMemberInput,
} from './types';

const LOCAL_STORAGE_KEY = 'tripsplit_local_bundles_v1';
const OFFLINE_CACHE_KEY = 'tripsplit_offline_cache_v1';
const LOCAL_AUDIT_KEY = 'tripsplit_local_audit_v1';
const BROADCAST_CHANNEL_NAME = 'tripsplit_realtime_sync';

function readJsonStore<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStore(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function readLocalBundles(): Record<string, TripBundle> {
  return readJsonStore<Record<string, TripBundle>>(LOCAL_STORAGE_KEY, {});
}

function writeLocalBundles(bundles: Record<string, TripBundle>, notifyTripId?: string) {
  writeJsonStore(LOCAL_STORAGE_KEY, bundles);
  if (notifyTripId && typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage({ tripId: notifyTripId, ts: Date.now() });
      ch.close();
    } catch {
      // ignore
    }
  }
}

export function cacheTripBundleOffline(bundle: TripBundle) {
  const cache = readJsonStore<Record<string, TripBundle>>(OFFLINE_CACHE_KEY, {});
  cache[bundle.trip.id] = bundle;
  writeJsonStore(OFFLINE_CACHE_KEY, cache);
}

export function getCachedTripBundleOffline(tripId: string): TripBundle | null {
  const cache = readJsonStore<Record<string, TripBundle>>(OFFLINE_CACHE_KEY, {});
  return cache[tripId] ?? null;
}

export function getCachedTripsOffline(): Trip[] {
  const cache = readJsonStore<Record<string, TripBundle>>(OFFLINE_CACHE_KEY, {});
  return Object.values(cache)
    .map((b) => b.trip)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function readLocalAuditLogs(tripId: string): AuditLogRecord[] {
  const all = readJsonStore<Record<string, AuditLogRecord[]>>(LOCAL_AUDIT_KEY, {});
  return all[tripId] ?? [];
}

export function appendLocalAuditLog(record: AuditLogRecord) {
  const all = readJsonStore<Record<string, AuditLogRecord[]>>(LOCAL_AUDIT_KEY, {});
  const list = all[record.trip_id] ?? [];
  all[record.trip_id] = [record, ...list].slice(0, 150);
  writeJsonStore(LOCAL_AUDIT_KEY, all);
}

function ensureLocalDemoSeeded(): Record<string, TripBundle> {
  const bundles = readLocalBundles();
  const hasDemo = Object.values(bundles).some((b) => b.trip.join_code === 'RAJ101');
  if (!hasDemo) {
    const demo = buildRajasthanDemoBundle();
    demo.auditLogs = [];
    bundles[demo.trip.id] = demo;
    writeLocalBundles(bundles);
  }
  return bundles;
}

function sanitizeMembersForClient(members: Member[]): Member[] {
  return members.map((m) => ({
    ...m,
    passcode: null,
    has_pin: m.has_pin ?? Boolean(m.passcode),
  }));
}

export const localRepository: TripRepositoryAdapter = {
  async logAuditEvent(record: AuditLogRecord): Promise<void> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[record.trip_id];
    if (bundle) {
      bundle.auditLogs = [record, ...(bundle.auditLogs ?? [])].slice(0, 150);
      writeLocalBundles(bundles, record.trip_id);
    }
  },

  async listRecentTrips(): Promise<Trip[]> {
    const bundles = ensureLocalDemoSeeded();
    return Object.values(bundles)
      .map((b) => b.trip)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async getOrSeedDemoTrip(): Promise<TripBundle> {
    const bundles = ensureLocalDemoSeeded();
    const existing = Object.values(bundles).find((b) => b.trip.join_code === 'RAJ101');
    if (existing) return existing;
    const demo = buildRajasthanDemoBundle();
    bundles[demo.trip.id] = demo;
    writeLocalBundles(bundles);
    return demo;
  },

  async createPreparedTrip(bundle: TripBundle): Promise<TripBundle> {
    const bundles = ensureLocalDemoSeeded();
    bundles[bundle.trip.id] = bundle;
    writeLocalBundles(bundles, bundle.trip.id);
    cacheTripBundleOffline(bundle);
    return bundle;
  },

  async findTripByJoinCode(cleanCode: string): Promise<Trip | null> {
    const bundles = ensureLocalDemoSeeded();
    const match = Object.values(bundles).find(
      (b) => b.trip.join_code.toUpperCase() === cleanCode
    );
    return match?.trip ?? null;
  },

  async fetchTripBundle(tripId: string): Promise<TripBundle | null> {
    const bundles = ensureLocalDemoSeeded();
    const found = bundles[tripId];
    if (!found) return null;
    return {
      ...found,
      members: sanitizeMembersForClient(found.members),
      auditLogs:
        found.auditLogs && found.auditLogs.length > 0
          ? found.auditLogs
          : readLocalAuditLogs(tripId),
    };
  },

  async verifyMemberSeatPin(
    tripId: string,
    memberId: string,
    hashedPin: string
  ): Promise<boolean> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    const member = bundle?.members.find((m) => m.id === memberId);
    if (!member) return false;
    if (!member.passcode) return true;
    return member.passcode === hashedPin;
  },

  async addMemberToTrip(member: Member, input: AddMemberInput): Promise<Member> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.members = [...bundle.members, member];
    bundle.trip.updated_at = new Date().toISOString();
    writeLocalBundles(bundles, input.tripId);
    return { ...member, passcode: null };
  },

  async updateMemberStatus(input: UpdateMemberInput): Promise<void> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.members = bundle.members.map((m) =>
      m.id === input.memberId
        ? {
            ...m,
            status: input.status,
            left_at:
              input.status === 'left'
                ? input.leftAtIso ?? new Date().toISOString()
                : null,
            joined_at: input.joinedAtIso ?? m.joined_at,
            role: input.role ?? m.role,
          }
        : m
    );
    bundle.trip.updated_at = new Date().toISOString();
    writeLocalBundles(bundles, input.tripId);
  },

  async updateStop(updatedStop: Stop, expectedVersion?: number): Promise<Stop> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[updatedStop.trip_id];
    if (!bundle) throw new Error('Trip not found');
    const existing = bundle.stops.find((s) => s.id === updatedStop.id);
    if (!existing) throw new Error('Stop no longer exists — list refreshed.');
    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new Error(
        'Stop was modified concurrently by another member. Refreshed latest itinerary!'
      );
    }
    bundle.stops = bundle.stops.map((s) => (s.id === updatedStop.id ? updatedStop : s));
    bundle.trip.updated_at = updatedStop.updated_at;
    writeLocalBundles(bundles, updatedStop.trip_id);
    return updatedStop;
  },

  async insertStop(newStop: Stop, prevStopToPromote: Stop | null): Promise<Stop> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[newStop.trip_id];
    if (!bundle) throw new Error('Trip not found');
    const updatedStops = bundle.stops.map((s) =>
      prevStopToPromote && s.id === prevStopToPromote.id
        ? {
            ...s,
            travel_mode_to_next: 'car' as TravelMode,
            updated_at: newStop.updated_at,
          }
        : s
    );
    bundle.stops = [...updatedStops, newStop].sort(
      (a, b) => a.order_index - b.order_index
    );
    bundle.trip.updated_at = newStop.updated_at;
    writeLocalBundles(bundles, newStop.trip_id);
    return newStop;
  },

  async updateLegTravelMode(input: UpdateLegModeInput): Promise<void> {
    const now = new Date().toISOString();
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    bundle.stops = bundle.stops.map((s) =>
      s.id === input.stopId
        ? { ...s, travel_mode_to_next: input.travelMode, updated_at: now }
        : s
    );
    writeLocalBundles(bundles, input.tripId);
  },

  async toggleMemberSkipStop(
    input: ToggleSkipStopInput,
    nextSkipped: string[]
  ): Promise<string[]> {
    const now = new Date().toISOString();
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (bundle) {
      bundle.stops = bundle.stops.map((s) =>
        s.id === input.stopId
          ? { ...s, skipped_member_ids: nextSkipped, updated_at: now }
          : s
      );
      writeLocalBundles(bundles, input.tripId);
    }
    return nextSkipped;
  },

  async reorderStops(tripId: string, orderedStopIds: string[]): Promise<void> {
    const now = new Date().toISOString();
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) throw new Error('Trip not found');
    const byId = new Map(bundle.stops.map((s) => [s.id, s]));
    bundle.stops = orderedStopIds
      .map((id, idx) => {
        const s = byId.get(id);
        if (!s) return null;
        const isLast = idx === orderedStopIds.length - 1;
        return {
          ...s,
          order_index: (idx + 1) * 1000,
          travel_mode_to_next: isLast
            ? ('none' as TravelMode)
            : s.travel_mode_to_next === 'none'
              ? ('car' as TravelMode)
              : s.travel_mode_to_next,
          updated_at: now,
        };
      })
      .filter((s): s is Stop => s !== null);
    writeLocalBundles(bundles, tripId);
  },

  async deleteStop(tripId: string, stopId: string): Promise<void> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.stops = bundle.stops.filter((s) => s.id !== stopId);
    writeLocalBundles(bundles, tripId);
  },

  async saveExpense(
    expenseRecord: ExpenseWithSplits,
    input: SaveExpenseInput
  ): Promise<ExpenseWithSplits> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[input.tripId];
    if (!bundle) throw new Error('Trip not found');
    const existingExp = input.expenseId
      ? bundle.expenses.find((e) => e.id === input.expenseId)
      : undefined;
    if (input.expenseId) {
      if (!existingExp) {
        throw new Error('Expense no longer exists — reload latest trip.');
      }
      if (
        input.expectedVersion !== undefined &&
        existingExp.version !== input.expectedVersion
      ) {
        throw new Error(
          'Another collaborator modified this expense while you were editing. Reloaded latest version.'
        );
      }
    }
    bundle.expenses = existingExp
      ? bundle.expenses.map((e) => (e.id === expenseRecord.id ? expenseRecord : e))
      : [expenseRecord, ...bundle.expenses];
    bundle.trip.updated_at = expenseRecord.updated_at;
    writeLocalBundles(bundles, input.tripId);
    return expenseRecord;
  },

  async deleteExpense(tripId: string, expenseId: string): Promise<void> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.expenses = bundle.expenses.filter((e) => e.id !== expenseId);
    writeLocalBundles(bundles, tripId);
  },

  async setTripClosedStatus(tripId: string, status: 'active' | 'closed'): Promise<void> {
    const now = new Date().toISOString();
    const closedAt = status === 'closed' ? now : null;
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.trip = { ...bundle.trip, status, closed_at: closedAt, updated_at: now };
    writeLocalBundles(bundles, tripId);
  },

  async updateTripBudget(tripId: string, budgetCents: number | null): Promise<void> {
    const now = new Date().toISOString();
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[tripId];
    if (!bundle) return;
    bundle.trip = { ...bundle.trip, budget_cents: budgetCents, updated_at: now };
    writeLocalBundles(bundles, tripId);
  },

  async recordSettlementPayment(payment: SettlementPayment): Promise<SettlementPayment> {
    const bundles = ensureLocalDemoSeeded();
    const bundle = bundles[payment.trip_id];
    if (!bundle) throw new Error('Trip not found');
    bundle.settlements = [payment, ...bundle.settlements];
    writeLocalBundles(bundles, payment.trip_id);
    return payment;
  },

  async resetDemoTrip(): Promise<TripBundle> {
    const bundles = readLocalBundles();
    const demo = buildRajasthanDemoBundle();
    for (const [k, b] of Object.entries(bundles)) {
      if (b.trip.join_code === 'RAJ101') delete bundles[k];
    }
    bundles[demo.trip.id] = demo;
    writeLocalBundles(bundles, demo.trip.id);
    return demo;
  },

  subscribeToTripUpdates(
    tripId: string,
    onRemoteChange: (source: string) => void
  ): () => void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return () => {};
    }
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    ch.onmessage = (ev) => {
      if (ev.data?.tripId === tripId) {
        onRemoteChange('local-tab');
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === LOCAL_STORAGE_KEY) {
        onRemoteChange('local-storage');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      ch.close();
      window.removeEventListener('storage', onStorage);
    };
  },
};
