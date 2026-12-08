'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import type { Stop, TravelMode } from '@/lib/types';
import { TRAVEL_MODE_META, estimateLegTravel } from '@/lib/tripsplit-engine';
import { MapPin } from 'lucide-react';

interface RouteMapProps {
  stops: Stop[];
  selectedStopId?: string | null;
  onSelectStop?: (stopId: string) => void;
}

export const RouteMap = memo(function RouteMap({
  stops,
  selectedStopId,
  onSelectStop,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const layerGroupRef = useRef<import('leaflet').LayerGroup | null>(null);

  const geocodedStops = useMemo(
    () => stops.filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number'),
    [stops]
  );

  const legendModes = useMemo(() => {
    const activeModes: TravelMode[] = [];
    for (let i = 0; i < geocodedStops.length - 1; i++) {
      const raw = geocodedStops[i].travel_mode_to_next;
      const m: TravelMode = raw === 'none' ? 'car' : raw;
      if (!activeModes.includes(m)) activeModes.push(m);
    }
    return activeModes.length > 0
      ? activeModes
      : (['train', 'car', 'bus'] as TravelMode[]);
  }, [geocodedStops]);

  useEffect(() => {
    let isMounted = true;

    async function renderMap() {
      if (!containerRef.current || geocodedStops.length === 0) return;

      const L = await import('leaflet');
      if (!isMounted || !containerRef.current) return;

      if (!mapRef.current) {
        mapRef.current = L.map(containerRef.current, {
          zoomControl: true,
          scrollWheelZoom: false,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 18,
        }).addTo(mapRef.current);

        layerGroupRef.current = L.layerGroup().addTo(mapRef.current);
      }

      const map = mapRef.current;
      const group = layerGroupRef.current;
      if (!map || !group) return;

      group.clearLayers();

      const bounds: [number, number][] = [];

      // Draw travel legs between consecutive geocoded stops
      for (let i = 0; i < geocodedStops.length - 1; i++) {
        const from = geocodedStops[i];
        const to = geocodedStops[i + 1];
        const mode = from.travel_mode_to_next;
        const meta = TRAVEL_MODE_META[mode] ?? TRAVEL_MODE_META.car;
        const est = estimateLegTravel(from, to, mode);

        const polyline = L.polyline(
          [
            [from.lat!, from.lng!],
            [to.lat!, to.lng!],
          ],
          {
            color: meta.color,
            weight: 4,
            opacity: 0.88,
            dashArray: mode === 'flight' ? '8 8' : mode === 'walking' ? '3 6' : undefined,
          }
        );

        polyline.bindTooltip(
          `${from.name} → ${to.name}<br/><strong>${meta.label}</strong>${
            est.distanceKm ? ` · ~${est.distanceKm} km (${est.durationLabel})` : ''
          }`,
          { sticky: true }
        );
        polyline.addTo(group);
      }

      // Draw numbered stop pins
      geocodedStops.forEach((stop, index) => {
        const coords: [number, number] = [stop.lat!, stop.lng!];
        bounds.push(coords);

        const isSelected = stop.id === selectedStopId;
        const isFirst = index === 0;
        const isLast = index === geocodedStops.length - 1;
        const bg = isFirst
          ? '#059669'
          : isLast
            ? '#7C3AED'
            : isSelected
              ? '#EA580C'
              : '#2563EB';

        const icon = L.divIcon({
          className: 'custom-stop-marker',
          html: `<div style="
            width: 30px;
            height: 30px;
            border-radius: 9999px;
            background: ${bg};
            color: #ffffff;
            border: 3px solid #ffffff;
            box-shadow: 0 3px 10px rgba(15, 23, 42, 0.35);
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            font-size: 12px;
            font-family: system-ui, sans-serif;
          ">${index + 1}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });

        const marker = L.marker(coords, { icon });
        marker.bindTooltip(`#${index + 1} ${stop.name}`, {
          direction: 'top',
          offset: [0, -14],
        });
        marker.bindPopup(
          `<div style="font-family: system-ui, sans-serif; min-width: 140px;">
            <div style="font-weight: 700; font-size: 13px; color: #0f172a;">#${index + 1} ${stop.name}</div>
            ${stop.notes ? `<div style="font-size: 11px; color: #475569; margin-top: 4px;">${stop.notes}</div>` : ''}
          </div>`
        );
        marker.on('click', () => {
          onSelectStop?.(stop.id);
        });
        marker.addTo(group);
      });

      if (bounds.length === 1) {
        map.setView(bounds[0], 11);
      } else if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
      }
    }

    renderMap();

    return () => {
      isMounted = false;
    };
  }, [geocodedStops, selectedStopId, onSelectStop]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  if (geocodedStops.length === 0) {
    return (
      <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-slate-700 dark:bg-slate-900">
        <MapPin className="mb-2 h-8 w-8 text-slate-400" />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          Map preview waiting for stop coordinates
        </p>
        <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
          Add recognizable city names (e.g. Delhi, Jaipur, Goa, Manali) to automatically
          plot your route.
        </p>
      </div>
    );
  }

  return (
    <div className="relative z-0 isolate overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div ref={containerRef} className="z-0 h-72 w-full sm:h-80" />
      <div className="space-y-1.5 border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">
            Interactive Route Map ({geocodedStops.length}/{stops.length} stops plotted)
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Origin
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-navy dark:bg-indigo-400" />{' '}
              Stop
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-coral" /> Destination
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200/70 pt-1.5 text-[11px] dark:border-slate-800">
          {legendModes.map((m) => (
            <span key={m} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3.5"
                style={{
                  backgroundColor: TRAVEL_MODE_META[m].color,
                  borderTop:
                    m === 'flight' || m === 'walking'
                      ? `2px dashed ${TRAVEL_MODE_META[m].color}`
                      : undefined,
                }}
              />
              {TRAVEL_MODE_META[m].label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
});
