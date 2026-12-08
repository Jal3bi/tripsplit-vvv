import type { SupabaseClient } from '@supabase/supabase-js';
import { RepoError, logNonFatalError } from '../errors';
import type {
  AuditLogRecord,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripBundle,
} from '../types';
import { getCachedTripBundleOffline, getCachedTripsOffline } from './local-adapter';
import { cacheTripBundleOffline } from './local-adapter';
import { toMemberDbRow } from './mappers';
import {
  assembleTripBundle,
  seedDemoRecords,
  subscribeToRealtimeTables,
} from './supabase-queries';
import type {
  AddMemberInput,
  SaveExpenseInput,
  ToggleSkipStopInput,
  TripRepositoryAdapter,
  UpdateLegModeInput,
  UpdateMemberInput,
} from './types';

async function persistEditedExpense(
  supabase: SupabaseClient,
  expenseRecord: ExpenseWithSplits,
  expectedVersion?: number
) {
  const { splits: _s, ...row } = expenseRecord;
  let query = supabase
    .from('expenses')
    .update({
      title: row.title,
      amount_cents: row.amount_cents,
      category: row.category,
      expense_date: row.expense_date,
      paid_by_member_id: row.paid_by_member_id,
      split_type: row.split_type,
      is_fixed_advance: row.is_fixed_advance,
      notes: row.notes,
      receipt_url: row.receipt_url ?? null,
      stop_id: row.stop_id ?? null,
      version: row.version,
      updated_at: row.updated_at,
    })
    .eq('id', expenseRecord.id);

  if (expectedVersion !== undefined) {
    query = query.eq('version', expectedVersion);
  }

  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw new RepoError('NETWORK', error.message, error);
  if (!data) {
    throw new RepoError(
      'CONFLICT',
      'Another collaborator modified or deleted this expense simultaneously. Reloaded latest version.'
    );
  }
  const { error: delErr } = await supabase
    .from('expense_splits')
    .delete()
    .eq('expense_id', expenseRecord.id);
  if (delErr) throw new RepoError('NETWORK', delErr.message, delErr);
}

export function createSupabaseRepository(
  supabase: SupabaseClient
): TripRepositoryAdapter {
  const repo: TripRepositoryAdapter = {
    async logAuditEvent(record: AuditLogRecord): Promise<void> {
      try {
        const { error } = await supabase.from('audit_logs').insert(record);
        if (error) logNonFatalError('logAuditEvent', error);
      } catch (err) {
        logNonFatalError('logAuditEvent.throw', err);
      }
    },

    async listRecentTrips(): Promise<Trip[]> {
      try {
        const { data, error } = await supabase
          .from('trips')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(20);
        if (error) throw new RepoError('NETWORK', error.message, error);
        return (data ?? []) as Trip[];
      } catch (err) {
        const cached = getCachedTripsOffline();
        if (cached.length > 0) return cached;
        throw err;
      }
    },

    getOrSeedDemoTrip: () => seedDemoRecords(supabase),

    async createPreparedTrip(
      bundle: TripBundle,
      stops: Stop[],
      creator: Member
    ): Promise<TripBundle> {
      const { error: tripErr } = await supabase.from('trips').insert(bundle.trip);
      if (tripErr) throw new RepoError('NETWORK', tripErr.message, tripErr);

      const { error: memErr } = await supabase
        .from('members')
        .insert(toMemberDbRow(creator));
      if (memErr) throw new RepoError('NETWORK', memErr.message, memErr);

      const { error: stopErr } = await supabase.from('stops').insert(stops);
      if (stopErr) throw new RepoError('NETWORK', stopErr.message, stopErr);

      cacheTripBundleOffline(bundle);
      return bundle;
    },

    async findTripByJoinCode(cleanCode: string): Promise<Trip | null> {
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .eq('join_code', cleanCode)
        .maybeSingle();
      if (error) throw new RepoError('NETWORK', error.message, error);
      return (data as Trip | null) ?? null;
    },

    async fetchTripBundle(tripId: string): Promise<TripBundle | null> {
      try {
        return await assembleTripBundle(supabase, tripId);
      } catch (err) {
        const cached = getCachedTripBundleOffline(tripId);
        if (cached) {
          logNonFatalError('fetchTripBundle.offlineFallback', err);
          return cached;
        }
        throw err;
      }
    },

    async verifyMemberSeatPin(
      _tripId: string,
      memberId: string,
      hashedPin: string
    ): Promise<boolean> {
      const { data, error } = await supabase.rpc('verify_member_pin', {
        p_member_id: memberId,
        p_pin_hash: hashedPin,
      });
      if (error) {
        throw new RepoError(
          'UNAUTHORIZED',
          `PIN verification RPC failed (${error.message}). Ensure supabase/migration_v2.sql is applied.`,
          error
        );
      }
      return Boolean(data);
    },

    async addMemberToTrip(member: Member, input: AddMemberInput): Promise<Member> {
      const { error } = await supabase.from('members').insert(toMemberDbRow(member));
      if (error) throw new RepoError('NETWORK', error.message, error);
      await supabase
        .from('trips')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', input.tripId);
      return { ...member, passcode: null };
    },

    async updateMemberStatus(input: UpdateMemberInput): Promise<void> {
      const patch: Partial<Member> = {
        status: input.status,
        left_at:
          input.status === 'left'
            ? input.leftAtIso ?? new Date().toISOString()
            : null,
      };
      if (input.joinedAtIso) patch.joined_at = input.joinedAtIso;
      if (input.role) patch.role = input.role;
      const { error } = await supabase
        .from('members')
        .update(patch)
        .eq('id', input.memberId);
      if (error) throw new RepoError('NETWORK', error.message, error);
    },

    async updateStop(updatedStop: Stop, expectedVersion?: number): Promise<Stop> {
      let query = supabase
        .from('stops')
        .update({
          name: updatedStop.name,
          travel_mode_to_next: updatedStop.travel_mode_to_next,
          arrival_at: updatedStop.arrival_at,
          departure_at: updatedStop.departure_at,
          duration_hours: updatedStop.duration_hours,
          notes: updatedStop.notes,
          lat: updatedStop.lat,
          lng: updatedStop.lng,
          version: updatedStop.version,
          updated_at: updatedStop.updated_at,
        })
        .eq('id', updatedStop.id);

      if (expectedVersion !== undefined) query = query.eq('version', expectedVersion);
      const { data, error } = await query.select().maybeSingle();
      if (error) throw new RepoError('NETWORK', error.message, error);
      if (!data) {
        throw new RepoError(
          'CONFLICT',
          'Stop was modified concurrently by another member. Refreshed latest itinerary!'
        );
      }
      return updatedStop;
    },

    async insertStop(newStop: Stop, prevStopToPromote: Stop | null): Promise<Stop> {
      if (prevStopToPromote) {
        await supabase
          .from('stops')
          .update({ travel_mode_to_next: 'car', updated_at: newStop.updated_at })
          .eq('id', prevStopToPromote.id);
      }
      const { error } = await supabase.from('stops').insert(newStop);
      if (error) throw new RepoError('NETWORK', error.message, error);
      return newStop;
    },

    async updateLegTravelMode(input: UpdateLegModeInput): Promise<void> {
      const { error } = await supabase
        .from('stops')
        .update({
          travel_mode_to_next: input.travelMode,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.stopId);
      if (error) throw new RepoError('NETWORK', error.message, error);
    },

    async toggleMemberSkipStop(
      input: ToggleSkipStopInput,
      nextSkipped: string[]
    ): Promise<string[]> {
      const { error } = await supabase
        .from('stops')
        .update({
          skipped_member_ids: nextSkipped,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input.stopId);
      if (error) throw new RepoError('NETWORK', error.message, error);
      return nextSkipped;
    },

    async reorderStops(_tripId: string, orderedStopIds: string[]): Promise<void> {
      const now = new Date().toISOString();
      await Promise.all(
        orderedStopIds.map((id, idx) =>
          supabase
            .from('stops')
            .update({ order_index: (idx + 1) * 1000, updated_at: now })
            .eq('id', id)
        )
      );
    },

    async deleteStop(_tripId: string, stopId: string): Promise<void> {
      const { error } = await supabase.from('stops').delete().eq('id', stopId);
      if (error) throw new RepoError('NETWORK', error.message, error);
    },

    async saveExpense(
      expenseRecord: ExpenseWithSplits,
      input: SaveExpenseInput
    ): Promise<ExpenseWithSplits> {
      const { splits, ...expenseRow } = expenseRecord;
      if (input.expenseId) {
        await persistEditedExpense(supabase, expenseRecord, input.expectedVersion);
      } else {
        const { error } = await supabase.from('expenses').insert(expenseRow);
        if (error) throw new RepoError('NETWORK', error.message, error);
      }
      if (splits.length > 0) {
        const { error: splitErr } = await supabase.from('expense_splits').insert(splits);
        if (splitErr) throw new RepoError('NETWORK', splitErr.message, splitErr);
      }
      return expenseRecord;
    },

    async deleteExpense(_tripId: string, expenseId: string): Promise<void> {
      const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
      if (error) throw new RepoError('NETWORK', error.message, error);
    },

    async setTripClosedStatus(tripId: string, status: 'active' | 'closed'): Promise<void> {
      const now = new Date().toISOString();
      const closedAt = status === 'closed' ? now : null;
      const { error } = await supabase
        .from('trips')
        .update({ status, closed_at: closedAt, updated_at: now })
        .eq('id', tripId);
      if (error) throw new RepoError('NETWORK', error.message, error);
    },

    async updateTripBudget(tripId: string, budgetCents: number | null): Promise<void> {
      const { error } = await supabase
        .from('trips')
        .update({ budget_cents: budgetCents, updated_at: new Date().toISOString() })
        .eq('id', tripId);
      if (error) throw new RepoError('NETWORK', error.message, error);
    },

    async recordSettlementPayment(
      payment: SettlementPayment
    ): Promise<SettlementPayment> {
      const { error } = await supabase.from('settlement_payments').insert(payment);
      if (error) throw new RepoError('NETWORK', error.message, error);
      return payment;
    },

    async resetDemoTrip(): Promise<TripBundle> {
      const { data: existing } = await supabase
        .from('trips')
        .select('id')
        .eq('join_code', 'RAJ101')
        .maybeSingle();
      if (existing) {
        await supabase.from('trips').delete().eq('id', existing.id);
      }
      return repo.getOrSeedDemoTrip();
    },

    subscribeToTripUpdates: (tripId, onRemoteChange) =>
      subscribeToRealtimeTables(supabase, tripId, onRemoteChange),
  };

  return repo;
}
