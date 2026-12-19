import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Activity,
  CheckCircle2,
  Maximize2,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import {
  DEMO_JUNCTIONS,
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
  onJumpToSimulation: () => void;
  onOpenIncidents: () => void;
}

type MapFilter = 'ALL' | 'CORRIDOR' | 'HIGH_PLUS';

const RISK_HEX: Record<RiskLevel, string> = {
  LOW: '#16a34a',
  MEDIUM: '#d97706',
  HIGH: '#ea580c',
  CRITICAL: '#dc2626',
};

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
  const color = RISK_HEX[state.decision.riskLevel];
  const ring = isSelected ? '0 0 0 3px #0f172a' : '0 1px 4px rgba(15,23,42,0.28)';
  const emgTag = state.decision.isEmergencyPriority ? ' · EMG' : '';
  const safeLabel = `${state.shortLabel} (${state.decision.riskLevel}${emgTag})`;

  return L.divIcon({
    className: 'atg-leaflet-marker',
    iconSize: [148, 34],
    iconAnchor: [74, 17],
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
  onJumpToSimulation,
  onOpenIncidents,
}: CommandMapPanelProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);

  const [filter, setFilter] = useState<MapFilter>('ALL');
  const defaultSelectedId =
    junctionStates.find((j) => j.isActiveSimulatedNode)?.id ?? DEMO_JUNCTIONS[0].id;
  const [selectedId, setSelectedId] = useState<string>(defaultSelectedId);

  const activeCorridors = useMemo(
    () => getActiveEmergencyCorridors(junctionStates),
    [junctionStates]
  );

  const visibleJunctions = useMemo(() => {
    if (filter === 'HIGH_PLUS') {
      return junctionStates.filter(
        (j) =>
          j.decision.riskLevel === 'HIGH' ||
          j.decision.riskLevel === 'CRITICAL' ||
          j.decision.isEmergencyPriority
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

  // Initialize Leaflet map once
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

    const bounds = L.latLngBounds(DEMO_JUNCTIONS.map((j) => [j.lat, j.lng]));
    map.fitBounds(bounds, { padding: [48, 48] });

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routesLayerRef.current = null;
    };
  }, []);

  // Update markers & emergency corridor routes whenever state changes
  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    const routesLayer = routesLayerRef.current;
    if (!markersLayer || !routesLayer) return;

    markersLayer.clearLayers();
    routesLayer.clearLayers();

    // Base faint network lines showing road corridor topology
    for (const corridor of EMERGENCY_CORRIDORS) {
      L.polyline(corridor.points, {
        color: '#94a3b8',
        weight: 2,
        opacity: 0.45,
        dashArray: '4 6',
      }).addTo(routesLayer);
    }

    // Highlight active emergency corridors dynamically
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
        zIndexOffset: state.decision.isEmergencyPriority
          ? 1000
          : state.id === selectedId
          ? 600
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
    const bounds = L.latLngBounds(DEMO_JUNCTIONS.map((j) => [j.lat, j.lng]));
    mapRef.current.fitBounds(bounds, { padding: [48, 48] });
  };

  const handleFocusJunction = (state: LiveJunctionState) => {
    setSelectedId(state.id);
    if (mapRef.current) {
      mapRef.current.flyTo([state.lat, state.lng], 14, { duration: 0.45 });
    }
  };

  const emergencyCount = junctionStates.filter(
    (j) => j.decision.isEmergencyPriority
  ).length;
  const clearanceRequestedCount = junctionStates.filter(
    (j) => j.clearanceStatus === 'Clearance Requested'
  ).length;
  const clearedCount = junctionStates.filter(
    (j) => j.clearanceStatus === 'Cleared by Police'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Interactive Corridor Command Map
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              OpenStreetMap view synced with the active simulation and decision engine. Locations and routes are illustrative <span className="font-mono font-medium text-slate-900">SIMULATED</span> coordinates for manual police corridor coordination.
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
              onClick={onJumpToSimulation}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5" />
              Live Simulation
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
            <span>Emergency Active: {emergencyCount}</span>
            <span>Clearance Requested: {clearanceRequestedCount}</span>
            <span>Cleared by Police: {clearedCount}</span>
          </div>
        </div>
      </section>

      {/* Active Emergency Corridor Notice */}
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
                Dashed red line indicates priority route needing manual police clearance. Route turns green once every junction along it is marked Cleared by Police.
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

      {/* Map + Selected Junction Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div
            ref={mapContainerRef}
            className="w-full h-[420px] rounded-lg border border-slate-200 overflow-hidden z-0"
            aria-label="Interactive OpenStreetMap corridor map"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Colors paired with text labels: LOW · MEDIUM · HIGH · CRITICAL
            </span>
            <span className="font-mono">
              OpenStreetMap · Illustrative SIMULATED coordinates
            </span>
          </div>
        </section>

        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="pb-3 border-b border-slate-200">
            <p className="text-xs font-mono text-slate-500">
              {selectedJunction.shortLabel} ·{' '}
              {selectedJunction.isActiveSimulatedNode ? 'Active Sim Node' : 'Baseline Node'}
            </p>
            <h2 className="mt-1 font-display text-base font-semibold text-slate-900">
              {selectedJunction.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">{selectedJunction.role}</p>
          </div>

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

      {/* Accessible Junction Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Monitored Corridor Junctions
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {visibleJunctions.length} of {junctionStates.length} shown
          </span>
        </div>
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
                    {j.isActiveSimulatedNode ? 'Active Sim' : 'Baseline'}
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                    <span className={RISK_TEXT[j.decision.riskLevel]}>
                      {j.decision.riskLevel}
                      {j.decision.isEmergencyPriority ? ' · EMG' : ''}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {j.decision.density.level} ({j.decision.density.compositeScore})
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {j.decision.density.totalVehicles}
                  </td>
                  <td className={`py-3 px-5 font-medium whitespace-nowrap ${CLEARANCE_TEXT[j.clearanceStatus]}`}>
                    {j.clearanceStatus}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
