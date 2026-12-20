import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CheckCircle2,
  Maximize2,
  ScanEye,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import {
  CORRIDOR_JUNCTIONS,
  EMERGENCY_CORRIDORS,
  getActiveEmergencyCorridors,
} from '../map/corridorNetwork';
import {
  CorridorClearanceStatus,
  LiveJunctionState,
  RiskLevel,
} from '../types/traffic';

interface CommandMapPanelProps {
  junctionStates: LiveJunctionState[];
  onUpdateClearance: (junctionId: string, status: CorridorClearanceStatus) => void;
  onOpenAnalyzer: () => void;
  onOpenIncidents: () => void;
}

type MapFilter = 'ALL' | 'CORRIDOR' | 'HIGH_PLUS';

const RISK_HEX: Record<RiskLevel, string> = {
  LOW: '#16a34a',
  MEDIUM: '#d97706',
  HIGH: '#ea580c',
  CRITICAL: '#dc2626',
};

const UNANALYZED_HEX = '#64748b';

const RISK_TEXT: Record<RiskLevel, string> = {
  LOW: 'text-emerald-800',
  MEDIUM: 'text-amber-800',
  HIGH: 'text-orange-800',
  CRITICAL: 'text-red-800',
};

const CLEARANCE_TEXT: Record<CorridorClearanceStatus, string> = {
  Monitoring: 'text-slate-600',
  'Clearance Requested': 'text-amber-800',
  'Cleared by Police': 'text-emerald-800',
};

function createJunctionIcon(state: LiveJunctionState, isSelected: boolean): L.DivIcon {
  const decision = state.decision;
  const color = decision ? RISK_HEX[decision.riskLevel] : UNANALYZED_HEX;
  const ring = isSelected ? '0 0 0 3px #0f172a' : '0 1px 4px rgba(15,23,42,0.28)';
  const emgTag = decision?.isEmergencyPriority ? ' · EMG' : '';
  const statusText = decision ? `${decision.riskLevel}${emgTag}` : 'No Video';
  const safeLabel = `${state.shortLabel} (${statusText})`;

  return L.divIcon({
    className: 'atg-leaflet-marker',
    iconSize: [164, 34],
    iconAnchor: [82, 17],
    html: `<div style="
      display:inline-flex;
      align-items:center;
      gap:6px;
      padding:4px 8px;
      background:#ffffff;
      border:2px solid ${color};
      border-radius:8px;
      box-shadow:${ring};
      font-family:'IBM Plex Mono', monospace;
      font-size:10px;
      font-weight:600;
      color:#0f172a;
      white-space:nowrap;
      cursor:pointer;
    "><span style="width:8px;height:8px;border-radius:999px;background:${color};flex-shrink:0;"></span><span>${safeLabel}</span></div>`,
  });
}

export function CommandMapPanel({
  junctionStates,
  onUpdateClearance,
  onOpenAnalyzer,
  onOpenIncidents,
}: CommandMapPanelProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);

  const [filter, setFilter] = useState<MapFilter>('ALL');
  const defaultSelectedId =
    junctionStates.find((j) => j.hasAnalysis)?.id ?? CORRIDOR_JUNCTIONS[0].id;
  const [selectedId, setSelectedId] = useState<string>(defaultSelectedId);

  const activeCorridors = useMemo(
    () => getActiveEmergencyCorridors(junctionStates),
    [junctionStates]
  );

  const visibleJunctions = useMemo(() => {
    if (filter === 'HIGH_PLUS') {
      return junctionStates.filter(
        (j) =>
          j.decision !== null &&
          (j.decision.riskLevel === 'HIGH' ||
            j.decision.riskLevel === 'CRITICAL' ||
            j.decision.isEmergencyPriority)
      );
    }
    if (filter === 'CORRIDOR') {
      const corridorSet = new Set(
        (activeCorridors.length > 0 ? activeCorridors : [EMERGENCY_CORRIDORS[0]]).flatMap(
          (c) => c.junctionIds
        )
      );
      return junctionStates.filter((j) => corridorSet.has(j.id));
    }
    return junctionStates;
  }, [junctionStates, filter, activeCorridors]);

  const selectedJunction =
    junctionStates.find((j) => j.id === selectedId) ?? junctionStates[0];

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [13.066, 80.246],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    routesLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const bounds = L.latLngBounds(CORRIDOR_JUNCTIONS.map((j) => [j.lat, j.lng]));
    map.fitBounds(bounds, { padding: [48, 48] });

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routesLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    const routesLayer = routesLayerRef.current;
    if (!markersLayer || !routesLayer) return;

    markersLayer.clearLayers();
    routesLayer.clearLayers();

    for (const corridor of EMERGENCY_CORRIDORS) {
      L.polyline(corridor.points, {
        color: '#94a3b8',
        weight: 2,
        opacity: 0.45,
        dashArray: '4 6',
      }).addTo(routesLayer);
    }

    for (const corridor of activeCorridors) {
      const allCleared = corridor.junctionIds.every((jId) => {
        const node = junctionStates.find((s) => s.id === jId);
        return node?.clearanceStatus === 'Cleared by Police';
      });

      L.polyline(corridor.points, {
        color: allCleared ? '#16a34a' : '#dc2626',
        weight: 5,
        opacity: 0.9,
        dashArray: allCleared ? undefined : '10 8',
      })
        .bindTooltip(
          allCleared
            ? `${corridor.name} — Cleared by Police`
            : `${corridor.name} — Active Priority`,
          { sticky: true }
        )
        .addTo(routesLayer);
    }

    for (const state of visibleJunctions) {
      const marker = L.marker([state.lat, state.lng], {
        icon: createJunctionIcon(state, state.id === selectedId),
        zIndexOffset: state.decision?.isEmergencyPriority
          ? 1000
          : state.id === selectedId
          ? 600
          : state.hasAnalysis
          ? 300
          : 100,
      });

      marker.on('click', () => {
        setSelectedId(state.id);
      });

      marker.addTo(markersLayer);
    }
  }, [visibleJunctions, activeCorridors, junctionStates, selectedId]);

  const handleFitBounds = () => {
    if (!mapRef.current) return;
    const bounds = L.latLngBounds(CORRIDOR_JUNCTIONS.map((j) => [j.lat, j.lng]));
    mapRef.current.fitBounds(bounds, { padding: [48, 48] });
  };

  const handleFocusJunction = (state: LiveJunctionState) => {
    setSelectedId(state.id);
    if (mapRef.current) {
      mapRef.current.flyTo([state.lat, state.lng], 14, { duration: 0.45 });
    }
  };

  const analyzedCount = junctionStates.filter((j) => j.hasAnalysis).length;
  const emergencyCount = junctionStates.filter(
    (j) => j.decision?.isEmergencyPriority
  ).length;
  const clearanceRequestedCount = junctionStates.filter(
    (j) => j.clearanceStatus === 'Clearance Requested'
  ).length;
  const clearedCount = junctionStates.filter(
    (j) => j.clearanceStatus === 'Cleared by Police'
  ).length;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Corridor Command Map
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Junction markers update strictly from analyzed video, photo, or webcam frames assigned to each location. Unanalyzed junctions display as awaiting video.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleFitBounds}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Fit All Junctions
            </button>
            <button
              type="button"
              onClick={onOpenAnalyzer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <ScanEye className="w-3.5 h-3.5" />
              Open Video Analyzer
            </button>
          </div>
        </div>

        <div className="pt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'ALL' as const, label: 'All Junctions' },
              { id: 'CORRIDOR' as const, label: 'Emergency Corridor' },
              { id: 'HIGH_PLUS' as const, label: 'High+ Risk' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === item.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600">
            <span>Analyzed: {analyzedCount}/{junctionStates.length}</span>
            <span>Emergency Active: {emergencyCount}</span>
            <span>Clearance Requested: {clearanceRequestedCount}</span>
            <span>Cleared: {clearedCount}</span>
          </div>
        </div>
      </section>

      {activeCorridors.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-3 bg-red-50 border border-red-200 rounded-xl p-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <Siren className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-red-900">
                Active Priority Route: {activeCorridors.map((c) => c.name).join(' · ')}
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                Dashed red line marks a priority corridor requiring manual police clearance. The route turns green once every junction on it is marked Cleared by Police.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenIncidents}
            className="text-xs font-medium text-red-900 underline underline-offset-2 whitespace-nowrap shrink-0"
          >
            View Incident Log
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div
            ref={mapContainerRef}
            className="w-full h-[420px] rounded-lg border border-slate-200 overflow-hidden z-0"
            aria-label="Interactive OpenStreetMap corridor map"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Labels: No Video · LOW · MEDIUM · HIGH · CRITICAL
            </span>
            <span className="font-mono">
              OpenStreetMap · Corridor Junctions
            </span>
          </div>
        </section>

        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="pb-3 border-b border-slate-200">
            <p className="text-xs font-mono text-slate-500">
              {selectedJunction.shortLabel} ·{' '}
              {selectedJunction.decision
                ? `${selectedJunction.decision.sourceMode} Analysis`
                : 'Awaiting Video'}
            </p>
            <h2 className="mt-1 font-display text-base font-semibold text-slate-900">
              {selectedJunction.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">{selectedJunction.role}</p>
          </div>

          {selectedJunction.decision ? (
            <>
              <div className="grid grid-cols-2 gap-3 py-4 border-b border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Risk Level</span>
                  <span
                    className={`font-mono font-semibold ${RISK_TEXT[selectedJunction.decision.riskLevel]}`}
                  >
                    {selectedJunction.decision.riskLevel} ({selectedJunction.decision.riskScore})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Density</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {selectedJunction.decision.density.level} (
                    {selectedJunction.decision.density.compositeScore})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Vehicles</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedJunction.decision.density.totalVehicles}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Corridor Status</span>
                  <span
                    className={`font-semibold ${CLEARANCE_TEXT[selectedJunction.clearanceStatus]}`}
                  >
                    {selectedJunction.clearanceStatus}
                  </span>
                </div>
              </div>

              <div className="py-4 border-b border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <ShieldAlert className="w-3.5 h-3.5 text-slate-700" />
                  <span>Decision & Recommended Action</span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed">
                  {selectedJunction.decision.alertMessage}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {selectedJunction.decision.recommendedActions[0]}
                </p>
              </div>
            </>
          ) : (
            <div className="py-6 border-b border-slate-200 space-y-3">
              <p className="text-sm font-medium text-slate-900">
                Awaiting video analysis
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                No traffic video, road photo, or webcam frame has been analyzed for this junction yet. Upload footage in the Video Analyzer and select <strong>{selectedJunction.name}</strong> to populate live metrics.
              </p>
              <button
                type="button"
                onClick={onOpenAnalyzer}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <ScanEye className="w-3.5 h-3.5" />
                Analyze Video for Junction
              </button>
            </div>
          )}

          <div className="pt-4 mt-auto space-y-2.5">
            <p className="text-xs font-semibold text-slate-900">
              Manual Police Clearance Status
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateClearance(selectedJunction.id, 'Clearance Requested')
                }
                className={`w-full px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  selectedJunction.clearanceStatus === 'Clearance Requested'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Request Police Clearance
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateClearance(selectedJunction.id, 'Cleared by Police')
                }
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  selectedJunction.clearanceStatus === 'Cleared by Police'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Cleared by Police
              </button>
              <button
                type="button"
                onClick={() => onUpdateClearance(selectedJunction.id, 'Monitoring')}
                className="w-full px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Return to Monitoring
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
              Human-in-the-loop only: updating status records police coordination and never controls public traffic signals autonomously.
            </p>
          </div>
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Monitored Corridor Junctions
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {visibleJunctions.length} of {junctionStates.length} shown
          </span>
        </div>
        {visibleJunctions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No junctions match this filter yet. Analyze a video frame to populate junction risk levels.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-5">Junction</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Source</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Risk Level</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Density</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Vehicles</th>
                  <th className="py-2.5 px-5 whitespace-nowrap">Clearance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {visibleJunctions.map((j) => (
                  <tr
                    key={j.id}
                    onClick={() => handleFocusJunction(j)}
                    className={`cursor-pointer transition-colors ${
                      selectedJunction.id === j.id ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-5 font-medium text-slate-900">
                      {j.name}
                      {j.isHospitalHub && (
                        <span className="ml-2 text-[11px] font-normal text-slate-500">
                          (Hospital Hub)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {j.decision ? j.decision.sourceMode : 'No Video'}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                      {j.decision ? (
                        <span className={RISK_TEXT[j.decision.riskLevel]}>
                          {j.decision.riskLevel}
                          {j.decision.isEmergencyPriority ? ' · EMG' : ''}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {j.decision
                        ? `${j.decision.density.level} (${j.decision.density.compositeScore})`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {j.decision ? j.decision.density.totalVehicles : '—'}
                    </td>
                    <td className={`py-3 px-5 font-medium whitespace-nowrap ${CLEARANCE_TEXT[j.clearanceStatus]}`}>
                      {j.clearanceStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
