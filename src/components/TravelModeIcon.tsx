'use client';

import {
  Bike,
  Bus,
  Car,
  Flag,
  Footprints,
  Plane,
  TrainFront,
} from 'lucide-react';
import type { TravelMode } from '@/lib/types';

export function TravelModeIcon({
  mode,
  className = 'h-4 w-4',
}: {
  mode: TravelMode;
  className?: string;
}) {
  switch (mode) {
    case 'car':
      return <Car className={className} />;
    case 'bus':
      return <Bus className={className} />;
    case 'train':
      return <TrainFront className={className} />;
    case 'flight':
      return <Plane className={className} />;
    case 'bike':
      return <Bike className={className} />;
    case 'walking':
      return <Footprints className={className} />;
    default:
      return <Flag className={className} />;
  }
}
