import type { SupabaseClient } from '@supabase/supabase-js';
import { buildRajasthanDemoBundle } from '../demo-seed';
import type {
  AuditLogRecord,
  ExpenseSplit,
  ExpenseWithSplits,
  Member,
  SettlementPayment,
  Stop,
  Trip,
  TripBundle,
} from '../types';
import {
  cacheTripBundleOffline,
  getCachedTripBundleOffline,
  getCachedTripsOffline,
  readLocalAuditLogs,
} from './local-adapter';
import type {
  AddMemberInput,
  SaveExpenseInput,
  ToggleSkipStopInput,
  TripRepositoryAdapter,
  UpdateLegModeInput,
  UpdateMemberInput,
} from './types';

function toMemberDbRow(member: Member) {
  const { has_pin: _hasPin, ...dbRow } = member;
  return dbRow;
}

const REALTIME_DEBOUNCE_MS = 300;

export function createSupabaseRepository(
  supabase: SupabaseClient
): TripRepositoryAdapter {
  const repo: TripRepositoryAdapter = {
    async logAuditEvent(record: AuditLogRecord): Promise<void> {
      try {
        await supabase.from('audit_logs').insert(record);
      } catch {
        // Ignore if audit_logs hasn't been enabled yet
      }
    },

    async listRecentTrips(): Promise<Trip[]> {
      try {
        const { data, error } = await supabase
          .from('trips')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(20);
        if (error) {
          const cached = getCachedTripsOffline();
          if (cached.length > 0) return cached;
          throw new Error(error.message);
        }
        return (data ?? []) as Trip[];
      } catch (err) {
        const cached = getCachedTripsOffline();
        if (cached.length > 0) return cached;
        throw err;
      }
    },

    async getOrSeedDemoTrip(): Promise<TripBundle> {
      const { data: existing } = await supabase
        .from('trips')
        .select('*')
        .eq('join_code', 'RAJ101')
        .maybeSingle();

      if (existing) {
        const bundle = await repo.fetchTripBundle(existing.id);
        if (bundle) return bundle;
      }

      const demo = buildRajasthanDemoBundle();
      const { error: tripErr } = await supabase.from('trips').insert(demo.trip);
      if (tripErr) {
        const { data: retry } = await supabase
          .from('trips')
          .select('*')
          .eq('join_code', 'RAJ101')
          .maybeSingle();
        if (retry) {
          const b = await repo.fetchTripBundle(retry.id);
          if (b) return b;
        }
        throw new Error(tripErr.message);
      }

      const { error: memErr } = await supabase
        .from('members')
        .insert(demo.members.map(toMemberDbRow));
      if (memErr) throw new Error(memErr.message);

      const { error: stopErr } = await supabase.from('stops').insert(demo.stops);
      if (stopErr) throw new Error(stopErr.message);

      const expenseRows = demo.expenses.map(({ splits: _s, ...rest }) => rest);
      const { error: expErr } = await supabase.from('expenses').insert(expenseRows);
      if (expErr) throw new Error(expErr.message);

      const splitRows = demo.expenses.flatMap((e) => e.splits);
      if (splitRows.length > 0) {
        const { error: splitErr } = await supabase
          .from('expense_splits')
          .insert(splitRows);
        if (splitErr) throw new Error(splitErr.message);
      }

      cacheTripBundleOffline(demo);
      return demo;
    },

    async createPreparedTrip(
      bundle: TripBundle,
      stops: Stop[],
      creator: Member
    ): Promise<TripBundle> {
      const { error: tripErr } = await supabase.from('trips').insert(bundle.trip);
      if (tripErr) throw new Error(tripErr.message);

      const { error: memErr } = await supabase
        .from('members')
        .insert(toMemberDbRow(creator));
      if (memErr) throw new Error(memErr.message);

      const { error: stopErr } = await supabase.from('stops').insert(stops);
      if (stopErr) throw new Error(stopErr.message);

      cacheTripBundleOffline(bundle);
      return bundle;
    },

    async findTripByJoinCode(cleanCode: string): Promise<Trip | null> {
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .eq('join_code', cleanCode)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as Trip | null) ?? null;
    },

    async fetchTripBundle(tripId: string): Promise<TripBundle | null> {
      try {
        const [
          tripRes,
          safeMembersRes,
          stopsRes,
          expensesRes,
          splitsRes,
          settlementsRes,
          auditRes,
        ] = await Promise.all([
          supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
          supabase.rpc('get_trip_members_safe', { p_trip_id: tripId }),
          supabase
            .from('stops')
            .select('*')
            .eq('trip_id', tripId)
            .order('order_index', { ascending: true }),
          supabase
            .from('expenses')
            .select('*')
            .eq('trip_id', tripId)
            .order('expense_date', { ascending: false }),
          supabase
            .from('expense_splits')
            .select('*, expenses!inner(trip_id)')
            .eq('expenses.trip_id', tripId),
          supabase
            .from('settlement_payments')
            .select('*')
            .eq('trip_id', tripId)
            .order('paid_at', { ascending: false }),
          supabase
            .from('audit_logs')
            .select('*')
            .eq('trip_id', tripId)
            .order('created_at', { ascending: false })
            .limit(100),
        ]);

        if (tripRes.error) throw new Error(tripRes.error.message);
        if (!tripRes.data) return null;

        let resolvedMembers: Member[] = [];
        if (safeMembersRes.error) {
          // Safe column projection matching REVOKE/GRANT privileges (never selects passcode)
          const { data: fallbackMembers, error: fallbackErr } = await supabase
            .from('members')
            .select(
              'id, trip_id, name, role, status, joined_at, left_at, avatar_color, upi_id, created_at'
            )
            .eq('trip_id', tripId)
            .order('joined_at', { ascending: true });
          if (fallbackErr) throw new Error(fallbackErr.message);
          resolvedMembers = ((fallbackMembers ?? []) as Member[]).map((m) => ({
            ...m,
            passcode: null,
            has_pin: false,
          }));
        } else {
          resolvedMembers = ((safeMembersRes.data ?? []) as Member[]).map((m) => ({
            ...m,
            passcode: null,
            has_pin: Boolean(m.has_pin),
          }));
        }

        const splitsByExpense = new Map<string, ExpenseSplit[]>();
        for (const row of (splitsRes.data ?? []) as Array<
          ExpenseSplit & { expenses?: unknown }
        >) {
          if (!row.expense_id) continue;
          const list = splitsByExpense.get(row.expense_id) ?? [];
          list.push({
            id: row.id,
            expense_id: row.expense_id,
            member_id: row.member_id,
            amount_cents: Number(row.amount_cents),
            is_explicit_override: Boolean(row.is_explicit_override),
          });
          splitsByExpense.set(row.expense_id, list);
        }

        const expenses: ExpenseWithSplits[] = (
          (expensesRes.data ?? []) as ExpenseWithSplits[]
        ).map((e) => ({
          ...e,
          amount_cents: Number(e.amount_cents),
          splits: splitsByExpense.get(e.id) ?? [],
        }));

        const remoteAudits = auditRes.error
          ? readLocalAuditLogs(tripId)
          : ((auditRes.data ?? []) as AuditLogRecord[]);

        const bundle: TripBundle = {
          trip: tripRes.data as Trip,
          members: resolvedMembers,
          stops: ((stopsRes.data ?? []) as Stop[]).sort(
            (a, b) => a.order_index - b.order_index
          ),
          expenses,
          settlements: ((settlementsRes.data ?? []) as SettlementPayment[]).map((s) => ({
            ...s,
            amount_cents: Number(s.amount_cents),
          })),
          auditLogs: remoteAudits,
        };

        cacheTripBundleOffline(bundle);
        return bundle;
      } catch (err) {
        const cached = getCachedTripBundleOffline(tripId);
        if (cached) return cached;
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
        throw new Error(
          `PIN verification RPC failed (${error.message}). Ensure supabase/migration_v2.sql is applied.`
        );
      }

      return Boolean(data);
    },

    async addMemberToTrip(member: Member, input: AddMemberInput): Promise<Member> {
      const { error } = await supabase.from('members').insert(toMemberDbRow(member));
      if (error) throw new Error(error.message);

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
      if (error) throw new Error(error.message);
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

      if (expectedVersion !== undefined) {
        query = query.eq('version', expectedVersion);
      }

      const { data, error } = await query.select().maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) {
        throw new Error(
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
      if (error) throw new Error(error.message);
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
      if (error) throw new Error(error.message);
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
      if (error) throw new Error(error.message);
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
      if (error) throw new Error(error.message);
    },

    async saveExpense(
      expenseRecord: ExpenseWithSplits,
      input: SaveExpenseInput
    ): Promise<ExpenseWithSplits> {
      const { splits, ...expenseRow } = expenseRecord;
      const isEdit = Boolean(input.expenseId);

      if (isEdit) {
        let q = supabase
          .from('expenses')
          .update({
            title: expenseRow.title,
            amount_cents: expenseRow.amount_cents,
            category: expenseRow.category,
            expense_date: expenseRow.expense_date,
            paid_by_member_id: expenseRow.paid_by_member_id,
            split_type: expenseRow.split_type,
            is_fixed_advance: expenseRow.is_fixed_advance,
            notes: expenseRow.notes,
            receipt_url: expenseRow.receipt_url ?? null,
            stop_id: expenseRow.stop_id ?? null,
            version: expenseRow.version,
            updated_at: expenseRow.updated_at,
          })
          .eq('id', expenseRecord.id);

        if (input.expectedVersion !== undefined) {
          q = q.eq('version', input.expectedVersion);
        }

        const { data, error } = await q.select('id').maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) {
          throw new Error(
            'Another collaborator modified or deleted this expense simultaneously. Reloaded latest version.'
          );
        }

        await supabase
          .from('expense_splits')
          .delete()
          .eq('expense_id', expenseRecord.id);
      } else {
        const { error } = await supabase.from('expenses').insert(expenseRow);
        if (error) throw new Error(error.message);
      }

      if (splits.length > 0) {
        const { error: splitErr } = await supabase.from('expense_splits').insert(splits);
        if (splitErr) throw new Error(splitErr.message);
      }

      return expenseRecord;
    },

    async deleteExpense(_tripId: string, expenseId: string): Promise<void> {
      const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
      if (error) throw new Error(error.message);
    },

    async setTripClosedStatus(tripId: string, status: 'active' | 'closed'): Promise<void> {
      const now = new Date().toISOString();
      const closedAt = status === 'closed' ? now : null;
      const { error } = await supabase
        .from('trips')
        .update({ status, closed_at: closedAt, updated_at: now })
        .eq('id', tripId);
      if (error) throw new Error(error.message);
    },

    async updateTripBudget(tripId: string, budgetCents: number | null): Promise<void> {
      const { error } = await supabase
        .from('trips')
        .update({ budget_cents: budgetCents, updated_at: new Date().toISOString() })
        .eq('id', tripId);
      if (error) throw new Error(error.message);
    },

    async recordSettlementPayment(
      payment: SettlementPayment
    ): Promise<SettlementPayment> {
      const { error } = await supabase.from('settlement_payments').insert(payment);
      if (error) throw new Error(error.message);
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

    subscribeToTripUpdates(
      tripId: string,
      onRemoteChange: (source: string) => void
    ): () => void {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let latestSource = 'realtime';

      const scheduleNotify = (source: string) => {
        latestSource = source;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          onRemoteChange(latestSource);
        }, REALTIME_DEBOUNCE_MS);
      };

      const channel = supabase
        .channel(`trip-sync-${tripId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
          () => scheduleNotify('trips')
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'members', filter: `trip_id=eq.${tripId}` },
          () => scheduleNotify('members')
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'stops', filter: `trip_id=eq.${tripId}` },
          () => scheduleNotify('stops')
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'expenses', filter: `trip_id=eq.${tripId}` },
          () => scheduleNotify('expenses')
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'expense_splits' },
          () => scheduleNotify('expense_splits')
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'settlement_payments',
            filter: `trip_id=eq.${tripId}`,
          },
          () => scheduleNotify('settlement_payments')
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'audit_logs',
            filter: `trip_id=eq.${tripId}`,
          },
          () => scheduleNotify('audit_logs')
        )
        .subscribe();

      return () => {
        if (timer) clearTimeout(timer);
        supabase.removeChannel(channel);
      };
    },
  };

  return repo;
}
