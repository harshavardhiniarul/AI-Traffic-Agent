import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Info,
  RotateCcw,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import { CAMERA_PROFILES, OBJECT_CLASS_CATALOG } from '../config/trafficConfig';
import { SCENARIO_PRESETS } from '../engine/presets';
import {
  CameraConfig,
  CameraProfileId,
  DecisionResult,
  DensityLevel,
  ObjectClassKey,
  RiskLevel,
  SourceMode,
  TrafficSnapshot,
} from '../types/traffic';

interface DecisionWorkbenchProps {
  snapshot: TrafficSnapshot;
  config: CameraConfig;
  decision: DecisionResult;
  activePresetId: string | null;
  onSelectPreset: (presetId: string) => void;
  onUpdateSnapshot: (next: TrafficSnapshot) => void;
  onSelectProfile: (profileId: CameraProfileId) => void;
  onResetCurrent: () => void;
}

const RISK_STYLES: Record<RiskLevel, { text: string; bg: string; border: string; bar: string }> = {
  LOW: {
    text: 'text-emerald-800',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    bar: 'bg-emerald-600',
  },
  MEDIUM: {
    text: 'text-amber-800',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    bar: 'bg-amber-500',
  },
  HIGH: {
    text: 'text-orange-800',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    bar: 'bg-orange-600',
  },
  CRITICAL: {
    text: 'text-red-800',
    bg: 'bg-red-50',
    border: 'border-red-200',
    bar: 'bg-red-600',
  },
};

const DENSITY_TEXT_STYLES: Record<DensityLevel, string> = {
  Low: 'text-emerald-800',
  Moderate: 'text-amber-800',
  Heavy: 'text-orange-800',
  Severe: 'text-red-800',
};

const SOURCE_MODES: SourceMode[] = ['SIMULATED', 'VIDEO', 'WEBCAM'];

export function DecisionWorkbench({
  snapshot,
  config,
  decision,
  activePresetId,
  onSelectPreset,
  onUpdateSnapshot,
  onSelectProfile,
  onResetCurrent,
}: DecisionWorkbenchProps) {
  const [copied, setCopied] = useState(false);

  const riskStyle = RISK_STYLES[decision.riskLevel];

  const updateCount = (key: ObjectClassKey, value: number) => {
    const clamped = Math.max(0, Math.min(40, Number.isNaN(value) ? 0 : value));
    onUpdateSnapshot({
      ...snapshot,
      counts: {
        ...snapshot.counts,
        [key]: clamped,
      },
    });
  };

  const toggleMovementFlag = (
    key:
      | 'wrongWayDetected'
      | 'unsafeDistanceDetected'
      | 'suddenStopDetected'
      | 'pedestrianCollisionRisk'
      | 'twoWheelerConflictRisk'
  ) => {
    onUpdateSnapshot({
      ...snapshot,
      movement: {
        ...snapshot.movement,
        [key]: !snapshot.movement[key],
      },
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(decision, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Intro + Scenario Selector */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Decision-Support Engine Workbench
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Test how traffic density, accident-risk indicators, and emergency vehicle priority combine into explainable police recommendations.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetCurrent}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Scenario
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied JSON' : 'Copy Decision JSON'}
            </button>
          </div>
        </div>

        <div className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <span className="text-xs font-medium text-slate-600">
              Load test scenario (all presets tagged as SIMULATED)
            </span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {SOURCE_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSnapshot({ ...snapshot, sourceMode: mode })}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    snapshot.sourceMode === mode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {SCENARIO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`text-left px-3.5 py-3 rounded-lg border transition-colors ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50/70 text-slate-900 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-sm font-semibold leading-snug">{preset.name}</div>
                  <div
                    className={`mt-0.5 text-xs ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {preset.themeTag}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Primary Two-Column Workbench: Inputs | Explainable Output */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Input Controls */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Observed Traffic Inputs
            </h2>
            <select
              aria-label="Select camera profile"
              value={config.profileId}
              onChange={(e) => onSelectProfile(e.target.value as CameraProfileId)}
              className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              {Object.values(CAMERA_PROFILES).map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.profileLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div>
            <label
              htmlFor="location-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Camera / Junction Name
            </label>
            <input
              id="location-input"
              type="text"
              value={snapshot.locationName}
              onChange={(e) =>
                onUpdateSnapshot({ ...snapshot, locationName: e.target.value })
              }
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            />
          </div>

          {/* Object Counts */}
          <div>
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-800">
                Detected Objects by Class
              </h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {decision.density.totalVehicles} vehicles · {snapshot.counts.person} persons
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              {OBJECT_CLASS_CATALOG.map((meta) => (
                <div
                  key={meta.key}
                  className="flex items-center justify-between gap-2 py-1 border-b border-slate-100"
                >
                  <div className="min-w-0">
                    <label
                      htmlFor={`count-${meta.key}`}
                      className="block text-xs font-medium text-slate-800 truncate"
                    >
                      {meta.label}
                    </label>
                    <span className="block text-[11px] text-slate-500">
                      {meta.cocoSupported ? 'COCO YOLO' : 'Sim / Custom'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Decrease ${meta.label}`}
                      onClick={() => updateCount(meta.key, snapshot.counts[meta.key] - 1)}
                      className="w-7 h-7 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 text-sm font-medium"
                    >
                      -
                    </button>
                    <input
                      id={`count-${meta.key}`}
                      type="number"
                      min={0}
                      max={40}
                      value={snapshot.counts[meta.key]}
                      onChange={(e) => updateCount(meta.key, parseInt(e.target.value, 10))}
                      className="w-10 text-center font-mono text-xs tabular-nums py-1 border border-slate-300 rounded text-slate-900"
                    />
                    <button
                      type="button"
                      aria-label={`Increase ${meta.label}`}
                      onClick={() => updateCount(meta.key, snapshot.counts[meta.key] + 1)}
                      className="w-7 h-7 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 text-sm font-medium"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Road Occupancy, Queue, Speed & Debounce */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="roi-slider" className="font-medium text-slate-700">
                  Road ROI Occupancy
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {snapshot.roiOccupancyPct}%
                </span>
              </div>
              <input
                id="roi-slider"
                type="range"
                min={0}
                max={100}
                value={snapshot.roiOccupancyPct}
                onChange={(e) =>
                  onUpdateSnapshot({
                    ...snapshot,
                    roiOccupancyPct: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="queue-slider" className="font-medium text-slate-700">
                  Queue Length (vehicle slots)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {snapshot.queueLength} / {config.severeQueueLength}
                </span>
              </div>
              <input
                id="queue-slider"
                type="range"
                min={0}
                max={24}
                value={snapshot.queueLength}
                onChange={(e) =>
                  onUpdateSnapshot({
                    ...snapshot,
                    queueLength: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="speed-slider" className="font-medium text-slate-700">
                  Relative Speed Index (uncalibrated)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {snapshot.movement.relativeSpeedIndex} (limit {config.overspeedThreshold})
                </span>
              </div>
              <input
                id="speed-slider"
                type="range"
                min={0}
                max={100}
                value={snapshot.movement.relativeSpeedIndex}
                onChange={(e) =>
                  onUpdateSnapshot({
                    ...snapshot,
                    movement: {
                      ...snapshot.movement,
                      relativeSpeedIndex: Number(e.target.value),
                    },
                  })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="frames-slider" className="font-medium text-slate-700">
                  Persistence Frames (false-alarm debounce)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {snapshot.movement.persistenceFrames} / min {config.minPersistenceFrames}
                </span>
              </div>
              <input
                id="frames-slider"
                type="range"
                min={1}
                max={10}
                value={snapshot.movement.persistenceFrames}
                onChange={(e) =>
                  onUpdateSnapshot({
                    ...snapshot,
                    movement: {
                      ...snapshot.movement,
                      persistenceFrames: Number(e.target.value),
                    },
                  })
                }
                className="w-full"
              />
            </div>
          </div>

          {/* Risk Indicator Flags */}
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-800">
              Observed Safety & Corridor Flags
            </h3>

            <label className="flex items-center justify-between gap-3 py-1.5 text-xs text-slate-800 cursor-pointer">
              <span>Emergency vehicle path blocked by queue</span>
              <input
                type="checkbox"
                checked={snapshot.emergencyPathBlocked}
                onChange={() =>
                  onUpdateSnapshot({
                    ...snapshot,
                    emergencyPathBlocked: !snapshot.emergencyPathBlocked,
                  })
                }
                className="w-4 h-4 accent-red-600 rounded"
              />
            </label>

            {[
              { key: 'wrongWayDetected' as const, label: 'Wrong-way vehicle trajectory' },
              { key: 'pedestrianCollisionRisk' as const, label: 'Pedestrian-vehicle collision risk' },
              { key: 'twoWheelerConflictRisk' as const, label: 'Two-wheeler lateral conflict risk' },
              { key: 'unsafeDistanceDetected' as const, label: 'Unsafe following distance' },
              { key: 'suddenStopDetected' as const, label: 'Sudden stopping / lane stall' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 py-1.5 text-xs text-slate-800 cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={snapshot.movement[item.key]}
                  onChange={() => toggleMovementFlag(item.key)}
                  className="w-4 h-4 accent-slate-900 rounded"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Right: Explainable Decision Output */}
        <section className="xl:col-span-7 space-y-5">
          {/* Emergency Priority Banner */}
          {decision.isEmergencyPriority && (
            <div
              role="alert"
              className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4"
            >
              <Siren className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-red-900">
                  Emergency Vehicle Priority Active
                </p>
                <p className="mt-0.5 text-xs text-red-800 leading-relaxed">
                  {decision.emergencyTypesDetected
                    .map((t) => (t === 'ambulance' ? 'Ambulance' : 'Fire Engine'))
                    .join(' and ')}{' '}
                  active in {decision.density.level.toLowerCase()} traffic at {snapshot.locationName}.
                  {' '}Source mode: {decision.sourceMode}
                  {decision.isSimulated ? ' (not a live camera detection).' : '.'}
                </p>
              </div>
            </div>
          )}

          {/* Decision Summary Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pb-3 border-b border-slate-200">
              <span>
                Source: <strong className="font-medium text-slate-900">{decision.sourceMode}</strong>
                {decision.isSimulated ? ' (simulated input)' : ' (camera pipeline input)'}
              </span>
              <span>
                {snapshot.locationName} · {config.profileLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Risk Level</p>
                <p className={`mt-1 font-display text-lg font-bold ${riskStyle.text}`}>
                  {decision.riskLevel}
                </p>
                <p className="font-mono text-xs tabular-nums text-slate-500">
                  {decision.riskScore} / 100 pts
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">Traffic Density</p>
                <p className={`mt-1 font-display text-lg font-bold ${DENSITY_TEXT_STYLES[decision.density.level]}`}>
                  {decision.density.level}
                </p>
                <p className="font-mono text-xs tabular-nums text-slate-500">
                  {decision.density.compositeScore} / 100
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">Vehicles</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {decision.density.totalVehicles}
                </p>
                <p className="font-mono text-xs tabular-nums text-slate-500">
                  {decision.density.weightedVehicleUnits} PCU eq.
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">Vulnerable Users</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {decision.density.vulnerableUserCount}
                </p>
                <p className="text-xs text-slate-500">
                  person + 2-wheeler
                </p>
              </div>
            </div>

            <div className={`mt-4 rounded-lg border px-4 py-3 ${riskStyle.bg} ${riskStyle.border}`}>
              <p className={`text-sm font-semibold ${riskStyle.text}`}>{decision.alertMessage}</p>
              <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                {decision.explanationSummary}
              </p>
            </div>

            {/* Density 4-Factor Breakdown */}
            <div className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Density Analysis Breakdown
                </h2>
                <span className="text-xs text-slate-500">
                  {decision.density.congestionStatus} · {decision.density.roadConditionStatus}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                {[
                  {
                    label: 'Capacity-Normalized Count',
                    value: decision.density.countComponent,
                    weight: config.densityWeights.vehicleCount,
                  },
                  {
                    label: 'Road ROI Occupancy',
                    value: decision.density.occupancyComponent,
                    weight: config.densityWeights.roiOccupancy,
                  },
                  {
                    label: 'Queue Length',
                    value: decision.density.queueComponent,
                    weight: config.densityWeights.queueLength,
                  },
                  {
                    label: 'Flow Slowdown Factor',
                    value: decision.density.slowdownComponent,
                    weight: config.densityWeights.slowdownFactor,
                  },
                ].map((metric) => (
                  <div key={metric.label}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-700">{metric.label}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {metric.value}% · wt {Math.round(metric.weight * 100)}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-800 rounded-full transition-all duration-200"
                        style={{ width: `${Math.min(100, metric.value)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Explainable Factors Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Explainable Risk Factors
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {decision.factors.length} triggered
              </span>
            </div>

            {decision.factors.length === 0 ? (
              <p className="py-5 text-sm text-slate-500">
                No risk factors triggered under the current inputs and {config.profileLabel.toLowerCase()} thresholds.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {decision.factors.map((factor) => {
                  const style = RISK_STYLES[factor.severity];
                  return (
                    <div key={factor.id} className="py-3.5 first:pt-3 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {factor.title}
                        </h3>
                        <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                          <span className={`font-semibold ${style.text}`}>
                            {factor.severity}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-700">+{factor.points} pts</span>
                          {factor.debounced && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="text-amber-700">Debounced</span>
                            </>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-xs font-mono text-slate-500">
                        {factor.observed}
                      </p>
                      <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                        {factor.explanation}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recommended Police Actions */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <ShieldAlert className="w-4 h-4 text-slate-700" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Recommended Traffic Police Actions
              </h2>
            </div>

            <ol className="mt-3 space-y-2.5">
              {decision.recommendedActions.map((action, index) => (
                <li key={action} className="flex items-start gap-3 text-sm text-slate-800">
                  <span className="font-mono text-xs tabular-nums text-slate-500 mt-0.5 shrink-0">
                    0{index + 1}.
                  </span>
                  <span className="leading-relaxed">{action}</span>
                </li>
              ))}
            </ol>

            <div className="mt-5 pt-4 border-t border-slate-200 space-y-2 text-xs text-slate-600 leading-relaxed">
              <p className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <span>{decision.limitationsNote}</span>
              </p>
              <p className="flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                <span>{decision.humanAuthorityNote}</span>
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
