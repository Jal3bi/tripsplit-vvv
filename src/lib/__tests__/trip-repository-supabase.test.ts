import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashMemberPin } from '../crypto';
import { createSupabaseRepository } from '../repo/supabase-adapter';
import type { ExpenseWithSplits, Member, Trip } from '../types';

function makeQueryMock(result: { data?: unknown; error?: { message: string } | null }) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    insert: vi.fn(async () => result),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => result),
    then: (resolve: (val: unknown) => void) => resolve(result),
  };
  return chain;
}

describe('Supabase TripRepository Adapter & Debounced Realtime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fetches safe member projections via get_trip_members_safe without exposing passcode hashes', async () => {
    const trip: Trip = {
      id: 'trip-1',
      name: 'Spiti Trip',
      origin: 'Delhi',
      destination: 'Kaza',
      start_date: '2026-12-01',
      end_date: '2026-12-05',
      base_currency: 'INR',
      join_code: 'SPT101',
      status: 'active',
      closed_at: null,
      version: 1,
      is_demo: false,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    };

    const rpcMock = vi.fn(async () => ({
      data: [
        {
          id: 'mem-1',
          trip_id: 'trip-1',
          name: 'Aman',
          role: 'admin',
          status: 'active',
          joined_at: '2026-12-01T08:00:00Z',
          left_at: null,
          avatar_color: '#181C62',
          upi_id: 'aman@okaxis',
          has_pin: true,
          created_at: '2026-12-01T08:00:00Z',
        },
      ],
      error: null,
    }));

    const fromMock = vi.fn((table: string) => {
      if (table === 'trips') return makeQueryMock({ data: trip, error: null });
      return makeQueryMock({ data: [], error: null });
    });

    const repo = createSupabaseRepository({
      from: fromMock,
      rpc: rpcMock,
    } as never);

    const bundle = await repo.fetchTripBundle('trip-1');
    expect(rpcMock).toHaveBeenCalledWith('get_trip_members_safe', {
      p_trip_id: 'trip-1',
    });
    expect(bundle?.members[0].has_pin).toBe(true);
    expect(bundle?.members[0].passcode).toBeNull();
  });

  it('never selects passcode in fallback member query if get_trip_members_safe errors', async () => {
    const trip: Trip = {
      id: 'trip-2',
      name: 'Goa',
      origin: 'Mumbai',
      destination: 'Goa',
      start_date: '2026-12-01',
      end_date: '2026-12-03',
      base_currency: 'INR',
      join_code: 'GOA101',
      status: 'active',
      closed_at: null,
      version: 1,
      is_demo: false,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    };

    const membersSelectSpy = vi.fn();
    const fromMock = vi.fn((table: string) => {
      if (table === 'trips') return makeQueryMock({ data: trip, error: null });
      if (table === 'members') {
        const chain = makeQueryMock({ data: [], error: null });
        chain.select = membersSelectSpy.mockImplementation(() => chain);
        return chain;
      }
      return makeQueryMock({ data: [], error: null });
    });

    const repo = createSupabaseRepository({
      from: fromMock,
      rpc: vi.fn(async () => ({ data: null, error: { message: 'rpc missing' } })),
    } as never);

    await repo.fetchTripBundle('trip-2');
    expect(membersSelectSpy).toHaveBeenCalledTimes(1);
    const colsArg = String(membersSelectSpy.mock.calls[0]?.[0] ?? '');
    expect(colsArg).not.toContain('passcode');
  });

  it('verifies PINs exclusively via verify_member_pin RPC and rejects fallback DB reads', async () => {
    const hash = await hashMemberPin('trip-1', '4321');
    const rpcMock = vi.fn(async () => ({ data: true, error: null }));
    const fromMock = vi.fn();

    const repo = createSupabaseRepository({
      from: fromMock,
      rpc: rpcMock,
    } as never);

    const ok = await repo.verifyMemberSeatPin('trip-1', 'mem-1', hash);
    expect(ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith('verify_member_pin', {
      p_member_id: 'mem-1',
      p_pin_hash: hash,
    });
    expect(fromMock).not.toHaveBeenCalled();

    const failingRepo = createSupabaseRepository({
      from: fromMock,
      rpc: vi.fn(async () => ({ data: null, error: { message: 'RPC unavailable' } })),
    } as never);

    await expect(failingRepo.verifyMemberSeatPin('trip-1', 'mem-1', hash)).rejects.toThrow(
      /verify_member_pin|PIN verification RPC failed/i
    );
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('strips computed has_pin field when inserting members into Postgres', async () => {
    const insertedRows: unknown[] = [];
    const fromMock = vi.fn((table: string) => {
      const chain = makeQueryMock({ data: null, error: null });
      if (table === 'members') {
        chain.insert = vi.fn(async (row: unknown) => {
          insertedRows.push(row);
          return { data: null, error: null };
        });
      }
      return chain;
    });

    const repo = createSupabaseRepository({
      from: fromMock,
      rpc: vi.fn(),
    } as never);

    const member: Member = {
      id: 'mem-2',
      trip_id: 'trip-1',
      name: 'Neha',
      role: 'member',
      status: 'active',
      joined_at: '2026-12-04T08:00:00Z',
      left_at: null,
      avatar_color: '#FF5A5F',
      upi_id: null,
      passcode: 'sha256:abcd',
      has_pin: true,
      created_at: '2026-12-04T08:00:00Z',
    };

    const returned = await repo.addMemberToTrip(member, {
      tripId: 'trip-1',
      name: 'Neha',
    });

    expect(insertedRows).toHaveLength(1);
    const payload = insertedRows[0] as Record<string, unknown>;
    expect('has_pin' in payload).toBe(false);
    expect(payload.passcode).toBe('sha256:abcd');
    expect(returned.passcode).toBeNull();
  });

  it('rejects concurrent expense edits when optimistic version match returns no row', async () => {
    const fromMock = vi.fn((table: string) => {
      if (table === 'expenses') {
        return makeQueryMock({ data: null, error: null });
      }
      return makeQueryMock({ data: [], error: null });
    });

    const repo = createSupabaseRepository({
      from: fromMock,
      rpc: vi.fn(),
    } as never);

    const record: ExpenseWithSplits = {
      id: 'exp-1',
      trip_id: 'trip-1',
      title: 'Hotel',
      amount_cents: 900000,
      category: 'stay',
      expense_date: '2026-12-01T10:00:00Z',
      paid_by_member_id: 'mem-1',
      split_type: 'equal',
      is_fixed_advance: true,
      notes: null,
      receipt_url: null,
      stop_id: null,
      created_by_member_id: 'mem-1',
      version: 2,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:05:00Z',
      splits: [],
    };

    await expect(
      repo.saveExpense(record, {
        tripId: 'trip-1',
        expenseId: 'exp-1',
        expectedVersion: 1,
        title: 'Hotel',
        amountCents: 900000,
        category: 'stay',
        expenseDateIso: '2026-12-01T10:00:00Z',
        paidByMemberId: 'mem-1',
        splitType: 'equal',
        isFixedAdvance: true,
        notes: null,
        createdByMemberId: 'mem-1',
        splits: [],
      })
    ).rejects.toThrow(/modified or deleted/i);
  });

  it('debounces rapid multi-table realtime notifications within 300ms into a single refresh', () => {
    const handlers: Array<() => void> = [];
    const removeChannel = vi.fn();

    const channelObj = {
      on: vi.fn((_event: string, _filter: unknown, cb: () => void) => {
        handlers.push(cb);
        return channelObj;
      }),
      subscribe: vi.fn(() => channelObj),
    };

    const repo = createSupabaseRepository({
      from: vi.fn(),
      rpc: vi.fn(),
      channel: vi.fn(() => channelObj),
      removeChannel,
    } as never);

    const onChange = vi.fn();
    const unsubscribe = repo.subscribeToTripUpdates('trip-1', onChange);

    // Burst across expenses, expense_splits, audit_logs, trips
    expect(handlers.length).toBe(7);
    handlers[3]();
    handlers[4]();
    vi.advanceTimersByTime(150);
    handlers[6]();
    expect(onChange).not.toHaveBeenCalled();

    // Fires once 300ms after last event in the burst
    vi.advanceTimersByTime(300);
    expect(onChange).toHaveBeenCalledTimes(1);

    // Pending timer cancelled cleanly on unmount/unsubscribe
    handlers[1]();
    unsubscribe();
    vi.advanceTimersByTime(500);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });
});
