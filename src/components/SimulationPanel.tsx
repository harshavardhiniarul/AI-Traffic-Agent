import {
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Siren,
  SkipForward,
  Flame,
  TrafficCone,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SIMULATION_SCENARIOS, getScenarioMeta } from '../simulation/trafficSimulation';
import {
  CameraConfig,
  DecisionResult,
  DensityLevel,
  RiskLevel,
  SimulationOverrides,
  SimulationScenarioId,
  SimulationTickPoint,
  TrafficSnapshot,
} from '../types/traffic';

interface SimulationPanelProps {
  scenarioId: SimulationScenarioId;
  isPlaying: boolean;
  speedMultiplier: number;
  tick: number;
  overrides: SimulationOverrides;
  snapshot: TrafficSnapshot;
  config: CameraConfig;
  decision: DecisionResult;
  history: SimulationTickPoint[];
  incidentCount: number;
  cooldownRemainingSec: number;
  onSelectScenario: (id: SimulationScenarioId) => void;
  onTogglePlay: () => void;
  onStep: () => void;
  onReset: () => void;
  onChangeSpeed: (speed: number) => void;
  onToggleOverride: (key: keyof SimulationOverrides) => void;
  onClearOverrides: () => void;
  onOpenIncidents: () => void;
}

const RISK_TEXT: Record<RiskLevel, string> = {
  LOW: 'text-emerald-800',
  MEDIUM: 'text-amber-800',
  HIGH: 'text-orange-800',
  CRITICAL: 'text-red-800',
};

const RISK_BOX: Record<RiskLevel, string> = {
  LOW: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  MEDIUM: 'bg-amber-50 border-amber-200 text-amber-900',
  HIGH: 'bg-orange-50 border-orange-200 text-orange-900',
  CRITICAL: 'bg-red-50 border-red-200 text-red-900',
};

const DENSITY_TEXT: Record<DensityLevel, string> = {
  Low: 'text-emerald-800',
  Moderate: 'text-amber-800',
  Heavy: 'text-orange-800',
  Severe: 'text-red-800',
};

interface SchematicVehicle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  label?: string;
}

function buildSchematicVehicles(
  snapshot: TrafficSnapshot,
  tick: number
): SchematicVehicle[] {
  const items: SchematicVehicle[] = [];
  const laneYs = [52, 86, 128, 162];
  const speedStep = Math.max(4, Math.round(snapshot.movement.relativeSpeedIndex * 0.45));
  const offset = (tick * speedStep) % 620;

  const pushVehicle = (
    key: string,
    index: number,
    w: number,
    h: number,
    fill: string,
    stroke: string,
    label?: string,
    preferredLane?: number
  ) => {
    const laneIdx = preferredLane ?? index % laneYs.length;
    const isEastbound = laneIdx < 2;
    const spacing = Math.max(44, 620 / Math.max(1, Math.min(10, Math.ceil(snapshot.counts.car / 2) + 3)));
    const rawX = (index * spacing + (isEastbound ? offset : -offset)) % 620;
    const x = rawX < 0 ? rawX + 620 : rawX;
    items.push({
      id: `${key}-${index}`,
      x: x + 20,
      y: laneYs[laneIdx] - h / 2,
      w,
      h,
      fill,
      stroke,
      label,
    });
  };

  // Emergency vehicles rendered clearly in the priority inner lane
  for (let i = 0; i < snapshot.counts.ambulance; i++) {
    pushVehicle('amb', i, 44, 20, '#fef2f2', '#dc2626', 'AMB', 1);
  }
  for (let i = 0; i < snapshot.counts.fire_engine; i++) {
    pushVehicle('fire', i, 52, 22, '#fef2f2', '#b91c1c', 'FIRE', 2);
  }

  // Heavy vehicles
  const busLimit = Math.min(4, snapshot.counts.bus);
  for (let i = 0; i < busLimit; i++) {
    pushVehicle('bus', i + 1, 48, 20, '#e2e8f0', '#334155', 'BUS', 0);
  }
  const truckLimit = Math.min(4, snapshot.counts.truck);
  for (let i = 0; i < truckLimit; i++) {
    pushVehicle('trk', i + 2, 46, 20, '#cbd5e1', '#334155', 'TRK', 3);
  }

  // Cars (capped for crisp schematic legibility)
  const carLimit = Math.min(14, snapshot.counts.car);
  for (let i = 0; i < carLimit; i++) {
    const isWrongWay = snapshot.movement.wrongWayDetected && i === 0;
    pushVehicle(
      'car',
      i,
      30,
      15,
      isWrongWay ? '#ffedd5' : '#f8fafc',
      isWrongWay ? '#c2410c' : '#475569',
      isWrongWay ? 'WW' : undefined,
      isWrongWay ? 1 : undefined
    );
  }

  // Two-wheelers
  const motoLimit = Math.min(8, snapshot.counts.motorcycle + snapshot.counts.bicycle);
  for (let i = 0; i < motoLimit; i++) {
    const conflict = snapshot.movement.twoWheelerConflictRisk && i < 2;
    pushVehicle(
      'tw',
      i,
      16,
      8,
      conflict ? '#fef3c7' : '#e0f2fe',
      conflict ? '#b45309' : '#0369a1'
    );
  }

  return items;
}

export function SimulationPanel({
  scenarioId,
  isPlaying,
  speedMultiplier,
  tick,
  overrides,
  snapshot,
  config,
  decision,
  history,
  incidentCount,
  cooldownRemainingSec,
  onSelectScenario,
  onTogglePlay,
  onStep,
  onReset,
  onChangeSpeed,
  onToggleOverride,
  onClearOverrides,
  onOpenIncidents,
}: SimulationPanelProps) {
  const scenario = getScenarioMeta(scenarioId);
  const vehicles = buildSchematicVehicles(snapshot, tick);
  const hasOverrides =
    overrides.injectAmbulance || overrides.injectFireEngine || overrides.congestionSurge;

  const pedestrianCount = Math.min(10, snapshot.counts.person);

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Continuous Traffic Simulation
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Live playback feeds simulated traffic snapshots into the Module 1 decision engine. Every alert generated here is tagged <span className="font-mono font-medium text-slate-900">SIMULATED</span> and kept distinct from real camera detections.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Start Simulation'}
            </button>
            <button
              type="button"
              onClick={onStep}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Step
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Scenario Selector */}
        <div className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
            <span className="text-xs font-medium text-slate-600">
              Select simulation scenario
            </span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[0.5, 1, 2].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onChangeSpeed(spd)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    speedMultiplier === spd
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {SIMULATION_SCENARIOS.map((item) => {
              const active = item.id === scenarioId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectScenario(item.id)}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50/70 text-slate-900 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-xs font-semibold leading-snug">{item.name}</div>
                  <div
                    className={`mt-0.5 text-[11px] ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {item.themeTag}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Manual Injections */}
          <div className="mt-4 pt-3.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-600 mr-1">
                Live demo injections:
              </span>
              <button
                type="button"
                onClick={() => onToggleOverride('injectAmbulance')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  overrides.injectAmbulance
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Siren className="w-3.5 h-3.5" />
                {overrides.injectAmbulance ? 'Ambulance Active' : 'Inject Ambulance'}
              </button>
              <button
                type="button"
                onClick={() => onToggleOverride('injectFireEngine')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  overrides.injectFireEngine
                    ? 'bg-red-700 text-white border-red-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                {overrides.injectFireEngine ? 'Fire Engine Active' : 'Inject Fire Engine'}
              </button>
              <button
                type="button"
                onClick={() => onToggleOverride('congestionSurge')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  overrides.congestionSurge
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <TrafficCone className="w-3.5 h-3.5" />
                {overrides.congestionSurge ? 'Congestion Surge On' : 'Congestion Surge'}
              </button>
              {hasOverrides && (
                <button
                  type="button"
                  onClick={onClearOverrides}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Clear Injections
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenIncidents}
              className="text-xs font-medium text-slate-900 hover:underline underline-offset-2 whitespace-nowrap shrink-0 font-mono tabular-nums"
            >
              Logged Incidents: {incidentCount}
            </button>
          </div>
        </div>
      </section>

      {/* Emergency Priority Banner */}
      {decision.isEmergencyPriority && (
        <div
          role="alert"
          className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4"
        >
          <Siren className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-red-900">
              {decision.alertMessage}
            </p>
            <p className="mt-0.5 text-xs text-red-800">
              Source: SIMULATED · Tick #{tick} · {scenario.locationName}
            </p>
          </div>
        </div>
      )}

      {/* 4-Column Telemetry Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Risk Level</p>
          <p className={`mt-1 font-display text-xl font-bold ${RISK_TEXT[decision.riskLevel]}`}>
            {decision.riskLevel}
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-500">
            {decision.riskScore} / 100 pts
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Traffic Density</p>
          <p className={`mt-1 font-display text-xl font-bold ${DENSITY_TEXT[decision.density.level]}`}>
            {decision.density.level}
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-500">
            {decision.density.compositeScore} / 100 · {snapshot.roiOccupancyPct}% ROI
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active Objects</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
            {decision.density.totalVehicles} vehicles
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-500">
            {decision.density.vulnerableUserCount} vulnerable · queue {snapshot.queueLength}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Simulation Tick & Log</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
            Tick #{tick}
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-500">
            {cooldownRemainingSec > 0
              ? `Logger cooldown: ${cooldownRemainingSec}s`
              : 'Logger ready (MEDIUM+)'}
          </p>
        </div>
      </section>

      {/* Main Split: Schematic Simulation View | Live Density & Risk Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Schematic Corridor Visualizer */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Schematic Corridor View
            </h2>
            <span className="text-xs font-mono text-slate-500">
              SIMULATED · {scenario.locationName}
            </span>
          </div>

          <div className="mt-4 flex-1 flex flex-col justify-center">
            <div className="w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
              <svg
                viewBox="0 0 660 214"
                className="w-full h-auto block"
                role="img"
                aria-label="Schematic top-down traffic simulation corridor showing current vehicle counts and emergency priority vehicles"
              >
                {/* Shoulders */}
                <rect x="0" y="0" width="660" height="214" fill="#e2e8f0" />
                {/* Asphalt Road */}
                <rect x="0" y="30" width="660" height="154" fill="#334155" />
                {/* ROI Zone Outline */}
                <rect
                  x="110"
                  y="32"
                  width="440"
                  height="150"
                  fill="none"
                  stroke={
                    decision.isEmergencyPriority
                      ? '#ef4444'
                      : decision.density.level === 'Severe'
                      ? '#f97316'
                      : '#94a3b8'
                  }
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                {/* Center Median */}
                <line x1="0" y1="107" x2="660" y2="107" stroke="#facc15" strokeWidth="2" />
                {/* Lane Dividers */}
                <line
                  x1="0"
                  y1="69"
                  x2="660"
                  y2="69"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                  strokeDasharray="12 10"
                />
                <line
                  x1="0"
                  y1="145"
                  x2="660"
                  y2="145"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                  strokeDasharray="12 10"
                />
                {/* Crosswalk Stripes */}
                {[38, 56, 74, 92, 114, 132, 150, 168].map((y) => (
                  <rect key={y} x="498" y={y} width="26" height="9" fill="#f8fafc" opacity="0.8" />
                ))}

                {/* Pedestrians */}
                {Array.from({ length: pedestrianCount }).map((_, idx) => {
                  const onCrossing = snapshot.movement.pedestrianCollisionRisk && idx < 3;
                  const px = onCrossing ? 506 + (idx % 2) * 10 : 490 + (idx % 5) * 12;
                  const py = onCrossing ? 66 + idx * 34 : idx % 2 === 0 ? 18 : 196;
                  return (
                    <circle
                      key={`ped-${idx}`}
                      cx={px}
                      cy={py}
                      r="5"
                      fill={onCrossing ? '#ef4444' : '#38bdf8'}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  );
                })}

                {/* Simulated Vehicles */}
                {vehicles.map((v) => (
                  <g key={v.id}>
                    <rect
                      x={v.x}
                      y={v.y}
                      width={v.w}
                      height={v.h}
                      rx="3"
                      fill={v.fill}
                      stroke={v.stroke}
                      strokeWidth={v.label === 'AMB' || v.label === 'FIRE' ? 2.2 : 1.2}
                    />
                    {v.label && (
                      <text
                        x={v.x + v.w / 2}
                        y={v.y + v.h / 2 + 3}
                        textAnchor="middle"
                        fontSize="8"
                        fontWeight="700"
                        fontFamily="IBM Plex Mono, monospace"
                        fill={v.label === 'AMB' || v.label === 'FIRE' ? '#991b1b' : '#0f172a'}
                      >
                        {v.label}
                      </text>
                    )}
                  </g>
                ))}

                {/* Schematic ROI caption */}
                <text
                  x="116"
                  y="24"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill="#334155"
                >
                  ROI ZONE · {snapshot.roiOccupancyPct}% OCCUPANCY · REL. SPEED {snapshot.movement.relativeSpeedIndex}
                </text>
                <text
                  x="560"
                  y="24"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill="#475569"
                >
                  SIMULATED
                </text>
              </svg>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 font-mono tabular-nums">
              <span>Car: {snapshot.counts.car}</span>
              <span>Moto: {snapshot.counts.motorcycle}</span>
              <span>Bus: {snapshot.counts.bus}</span>
              <span>Truck: {snapshot.counts.truck}</span>
              <span>Bicycle: {snapshot.counts.bicycle}</span>
              <span>Person: {snapshot.counts.person}</span>
              <span className={snapshot.counts.ambulance > 0 ? 'text-red-700 font-semibold' : ''}>
                Ambulance: {snapshot.counts.ambulance}
              </span>
              <span className={snapshot.counts.fire_engine > 0 ? 'text-red-700 font-semibold' : ''}>
                Fire: {snapshot.counts.fire_engine}
              </span>
            </div>
          </div>
        </section>

        {/* Live Density & Risk Trend Chart */}
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Live Density & Risk Trend
            </h2>
            <span className="text-xs text-slate-500">
              Dark: Risk Score · Blue: Density Score
            </span>
          </div>

          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="timeLabel"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine
                  y={config.densityThresholds.heavy}
                  stroke="#ea580c"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Heavy',
                    position: 'insideTopRight',
                    fill: '#c2410c',
                    fontSize: 10,
                  }}
                />
                <ReferenceLine
                  y={config.densityThresholds.severe}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Severe',
                    position: 'insideTopRight',
                    fill: '#b91c1c',
                    fontSize: 10,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="densityScore"
                  name="Density Score"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="riskScore"
                  name="Risk Score"
                  stroke="#0f172a"
                  strokeWidth={2.2}
                  dot={(dotProps) => {
                    const point = dotProps.payload as SimulationTickPoint;
                    if (!point?.isEmergencyPriority) return <g key={`empty-${dotProps.index}`} />;
                    return (
                      <circle
                        key={`emg-${dotProps.index}`}
                        cx={dotProps.cx}
                        cy={dotProps.cy}
                        r={4}
                        fill="#dc2626"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    );
                  }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <p className="mt-2 text-xs text-slate-500">
            Red markers on the risk line indicate ticks where an emergency vehicle priority alert was active. Showing last {history.length} ticks.
          </p>
        </section>
      </div>

      {/* Live Explainable Decision Output */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-700" />
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Current Decision & Recommended Police Actions
            </h2>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Profile: {config.profileLabel} · SIMULATED
          </span>
        </div>

        <div className={`mt-4 rounded-lg border px-4 py-3 ${RISK_BOX[decision.riskLevel]}`}>
          <p className="text-sm font-semibold">{decision.alertMessage}</p>
          <p className="mt-1 text-xs leading-relaxed opacity-90">
            {decision.explanationSummary}
          </p>
        </div>

        <ol className="mt-4 space-y-2">
          {decision.recommendedActions.map((action, index) => (
            <li key={action} className="flex items-start gap-3 text-sm text-slate-800">
              <span className="font-mono text-xs tabular-nums text-slate-500 mt-0.5 shrink-0">
                0{index + 1}.
              </span>
              <span>{action}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
