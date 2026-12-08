'use client';

import { memo } from 'react';
import type { StopCostItem, Trip, TripAnalysis } from '@/lib/types';
import { CategoryAndTrendCharts } from './CategoryAndTrendCharts';
import { CostPerStopCard, MemberBreakdownCard } from './MemberBreakdownCard';

interface SettlementChartsProps {
  trip: Trip;
  analysis: TripAnalysis;
  costPerStop: StopCostItem[];
}

export const SettlementCharts = memo(function SettlementCharts({
  trip,
  analysis,
  costPerStop,
}: SettlementChartsProps) {
  return (
    <>
      <CategoryAndTrendCharts trip={trip} analysis={analysis} />
      <CostPerStopCard trip={trip} costPerStop={costPerStop} />
      <MemberBreakdownCard trip={trip} analysis={analysis} />
    </>
  );
});
