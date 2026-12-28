import { APIProvider, AdvancedMarker, Map } from '@vis.gl/react-google-maps';
import { MapPin, Navigation } from 'lucide-react';
import { formatINR } from '../lib/format.ts';
import type { PublicProvider } from '../lib/types.ts';

interface LocationMapProps {
  centerLat: number;
  centerLng: number;
  cityLabel: string;
  radiusKm: number;
  providers: PublicProvider[];
  onSelectProvider: (p: PublicProvider) => void;
  hasGps: boolean;
}

const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

export function LocationMap({
  centerLat,
  centerLng,
  cityLabel,
  radiusKm,
  providers,
  onSelectProvider,
  hasGps,
}: LocationMapProps) {
  if (MAPS_KEY) {
    return (
      <div className="w-full h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative">
        <APIProvider apiKey={MAPS_KEY} language="en" region="IN">
          <Map
            style={{ width: '100%', height: '100%' }}
            defaultCenter={{ lat: centerLat, lng: centerLng }}
            center={{ lat: centerLat, lng: centerLng }}
            defaultZoom={12}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            gestureHandling="greedy"
          >
            <AdvancedMarker position={{ lat: centerLat, lng: centerLng }} title="Your location">
              <div className="w-5 h-5 rounded-full bg-[#0B1426] border-2 border-[#DFBC4F] shadow-md" />
            </AdvancedMarker>
            {providers.map((p) => (
              <AdvancedMarker
                key={p.id}
                position={{ lat: p.lat, lng: p.lng }}
                title={`${p.displayName} · ${formatINR(p.hourlyRate)}/hr`}
                onClick={() => onSelectProvider(p)}
              >
                <div className="px-2.5 py-1 rounded-md bg-[#0B1426] text-white text-xs font-medium border border-[#C9A227] shadow-md cursor-pointer hover:bg-[#13223D] whitespace-nowrap">
                  {formatINR(p.hourlyRate)}/hr
                </div>
              </AdvancedMarker>
            ))}
          </Map>
        </APIProvider>
      </div>
    );
  }

  // Honest coordinate-based fallback view when VITE_GOOGLE_MAPS_API_KEY is not configured yet
  const maxDist = Math.max(radiusKm, 10, ...providers.map((p) => p.distanceKm ?? 4));

  return (
    <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-[#0B1426] text-white">
      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-200">
          <Navigation className="w-3.5 h-3.5 text-[#DFBC4F]" />
          <span className="font-medium">{cityLabel}</span>
          <span className="text-slate-400">·</span>
          <span className="tabular-nums text-slate-300">Radius {radiusKm} km</span>
          <span className="text-slate-400">·</span>
          <span className="text-slate-300">{hasGps ? 'Live GPS' : 'City Center'}</span>
        </div>
        <span className="text-amber-300/90">
          Configure VITE_GOOGLE_MAPS_API_KEY for live Google Maps tiles
        </span>
      </div>

      <div className="relative h-[360px] w-full overflow-hidden flex items-center justify-center">
        {/* Concentric distance rings */}
        {[28, 56, 84].map((size, idx) => (
          <div
            key={size}
            style={{ width: `${size}%`, height: `${size}%` }}
            className="absolute rounded-full border border-white/10 pointer-events-none"
          >
            <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-[#0B1426] px-1.5 text-[10px] text-slate-400 font-mono tabular-nums">
              {Math.round(((idx + 1) / 3) * maxDist)} km
            </span>
          </div>
        ))}
        <div className="absolute inset-x-0 h-px bg-white/10 pointer-events-none" />
        <div className="absolute inset-y-0 w-px bg-white/10 pointer-events-none" />

        {/* Center user pin */}
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-4 h-4 rounded-full bg-[#DFBC4F] border-2 border-white shadow-lg" />
          <span className="mt-1 text-[11px] font-medium text-[#DFBC4F]">You</span>
        </div>

        {/* Provider markers plotted by bearing + distance */}
        {providers.map((p, idx) => {
          const dLat = p.lat - centerLat;
          const dLng = p.lng - centerLng;
          const dist = p.distanceKm ?? Math.min(maxDist * 0.6, 5 + idx * 3);
          const angle =
            dLat === 0 && dLng === 0 ? (idx * 2.1) % (Math.PI * 2) : Math.atan2(dLat, dLng);
          const rPct = Math.min(39, Math.max(12, (dist / maxDist) * 39));
          const left = 50 + Math.cos(angle) * rPct;
          const top = 50 - Math.sin(angle) * rPct;

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectProvider(p)}
              style={{ left: `${left}%`, top: `${top}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white text-[#0B1426] shadow-lg hover:bg-[#DFBC4F] transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
            >
              <MapPin className="w-3.5 h-3.5 text-[#9E7C16] shrink-0" />
              <span className="text-xs font-semibold">{p.displayName.split(' ')[0]}</span>
              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                {formatINR(p.hourlyRate)}/h
              </span>
            </button>
          );
        })}

        {providers.length === 0 && (
          <div className="absolute bottom-6 px-4 py-2 rounded-lg bg-white/10 text-xs text-slate-200">
            No verified providers match this filter in {cityLabel}. Try increasing the radius or selecting All India.
          </div>
        )}
      </div>
    </div>
  );
}
