'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchTripBundle,
  subscribeToTripUpdates,
} from '@/lib/trip-repository';
import { analyzeTrip } from '@/lib/tripsplit-engine';
import type { Member, TripAnalysis, TripBundle } from '@/lib/types';

interface UseTripBundleResult {
  bundle: TripBundle | null;
  setBundle: React.Dispatch<React.SetStateAction<TripBundle | null>>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  syncNotice: string | null;
  actingMemberId: string | null;
  actingMember: Member | null;
  analysis: TripAnalysis | null;
  loadBundle: (silent?: boolean) => Promise<void>;
  signIntoSeat: (memberId: string) => void;
  clearActorSession: () => void;
}

export function useTripBundle(
  tripId: string,
  joinCodeParam: string | null,
  options?: {
    onRequireAuth?: (members: Member[]) => void;
  }
): UseTripBundleResult {
  const onRequireAuth = options?.onRequireAuth;

  const [bundle, setBundle] = useState<TripBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [actingMemberId, setActingMemberId] = useState<string | null>(null);

  const loadBundle = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const data = await fetchTripBundle(tripId);
        if (!data) {
          setError('Trip not found. Check the link or join code.');
          return;
        }
        setBundle(data);
        setError(null);

        if (typeof window !== 'undefined') {
          const savedActor = window.localStorage.getItem(`tripsplit_actor_${tripId}`);
          if (savedActor && data.members.some((m) => m.id === savedActor)) {
            setActingMemberId(savedActor);
          } else if (data.trip.is_demo && !joinCodeParam) {
            const demoAdmin = data.members[0]?.id ?? null;
            setActingMemberId(demoAdmin);
            if (demoAdmin) {
              window.localStorage.setItem(`tripsplit_actor_${tripId}`, demoAdmin);
            }
          } else {
            setActingMemberId(null);
            if (!silent) {
              onRequireAuth?.(data.members);
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load trip');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tripId, joinCodeParam, onRequireAuth]
  );

  useEffect(() => {
    loadBundle(false);
  }, [loadBundle]);

  useEffect(() => {
    const unsubscribe = subscribeToTripUpdates(tripId, () => {
      loadBundle(true);
      setSyncNotice('Synced live update from collaborator');
      setTimeout(() => setSyncNotice(null), 3000);
    });
    return unsubscribe;
  }, [tripId, loadBundle]);

  const actingMember: Member | null = useMemo(() => {
    if (!bundle || !actingMemberId) return null;
    return bundle.members.find((m) => m.id === actingMemberId) ?? null;
  }, [bundle, actingMemberId]);

  const analysis: TripAnalysis | null = useMemo(() => {
    if (!bundle) return null;
    return analyzeTrip(bundle.trip, bundle.members, bundle.expenses);
  }, [bundle]);

  const signIntoSeat = useCallback(
    (memberId: string) => {
      setActingMemberId(memberId);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(`tripsplit_actor_${tripId}`, memberId);
      }
    },
    [tripId]
  );

  const clearActorSession = useCallback(() => {
    setActingMemberId(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(`tripsplit_actor_${tripId}`);
    }
  }, [tripId]);

  return {
    bundle,
    setBundle,
    loading,
    refreshing,
    error,
    syncNotice,
    actingMemberId,
    actingMember,
    analysis,
    loadBundle,
    signIntoSeat,
    clearActorSession,
  };
}
