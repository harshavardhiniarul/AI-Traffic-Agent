import { RotateCcw } from 'lucide-react';
import { CAMERA_PROFILES } from '../config/trafficConfig';
import { CameraConfig, CameraProfileId } from '../types/traffic';

interface ConfigPanelProps {
  config: CameraConfig;
  onUpdateConfig: (next: CameraConfig) => void;
  onSelectProfile: (profileId: CameraProfileId) => void;
  onResetProfile: () => void;
}

export function ConfigPanel({
  config,
  onUpdateConfig,
  onSelectProfile,
  onResetProfile,
}: ConfigPanelProps) {
  const updateThreshold = (key: 'moderate' | 'heavy' | 'severe', value: number) => {
    onUpdateConfig({
      ...config,
      densityThresholds: {
        ...config.densityThresholds,
        [key]: value,
      },
    });
  };

  const updateWeight = (
    key: 'vehicleCount' | 'roiOccupancy' | 'queueLength' | 'slowdownFactor',
    value: number
  ) => {
    onUpdateConfig({
      ...config,
      densityWeights: {
        ...config.densityWeights,
        [key]: value,
      },
    });
  };

  const weightTotal = Math.round(
    (config.densityWeights.vehicleCount +
      config.densityWeights.roiOccupancy +
      config.densityWeights.queueLength +
      config.densityWeights.slowdownFactor) *
      100
  );

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Camera & Threshold Configuration
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Adjust density cutoffs, scoring weights, and safety thresholds for each road camera profile. Changes apply live in the Decision Engine.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetProfile}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Profile Defaults
          </button>
        </div>

        <div className="pt-4">
          <p className="text-xs font-medium text-slate-600 mb-2.5">Active Camera View Profile</p>
          <div className="flex flex-wrap gap-2">
            {Object.values(CAMERA_PROFILES).map((profile) => {
              const active = config.profileId === profile.profileId;
              return (
                <button
                  key={profile.profileId}
                  type="button"
                  onClick={() => onSelectProfile(profile.profileId)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {profile.profileLabel}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Capacity & Risk Thresholds */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
            Road Capacity & Risk Thresholds
          </h2>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="cfg-capacity" className="font-medium text-slate-700">
                ROI Vehicle Capacity (PCU equivalent)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {config.roiVehicleCapacity}
              </span>
            </div>
            <input
              id="cfg-capacity"
              type="range"
              min={6}
              max={60}
              value={config.roiVehicleCapacity}
              onChange={(e) =>
                onUpdateConfig({ ...config, roiVehicleCapacity: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="cfg-queue" className="font-medium text-slate-700">
                Severe Queue Length Reference (vehicle slots)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {config.severeQueueLength}
              </span>
            </div>
            <input
              id="cfg-queue"
              type="range"
              min={4}
              max={30}
              value={config.severeQueueLength}
              onChange={(e) =>
                onUpdateConfig({ ...config, severeQueueLength: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="cfg-speed" className="font-medium text-slate-700">
                Overspeed Indicator Threshold (0–100)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {config.overspeedThreshold}
              </span>
            </div>
            <input
              id="cfg-speed"
              type="range"
              min={30}
              max={95}
              value={config.overspeedThreshold}
              onChange={(e) =>
                onUpdateConfig({ ...config, overspeedThreshold: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="cfg-debounce" className="font-medium text-slate-700">
                Minimum Persistence Frames (false-alarm debounce)
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {config.minPersistenceFrames} frames
              </span>
            </div>
            <input
              id="cfg-debounce"
              type="range"
              min={1}
              max={8}
              value={config.minPersistenceFrames}
              onChange={(e) =>
                onUpdateConfig({ ...config, minPersistenceFrames: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>

          <label className="flex items-start justify-between gap-3 pt-3 border-t border-slate-200 cursor-pointer">
            <div>
              <span className="block text-xs font-medium text-slate-800">
                Homography calibration configured
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                Leave unchecked for uncalibrated single-camera CCTV views so speed warnings explicitly state relative estimation.
              </span>
            </div>
            <input
              type="checkbox"
              checked={config.cameraCalibrated}
              onChange={() =>
                onUpdateConfig({ ...config, cameraCalibrated: !config.cameraCalibrated })
              }
              className="mt-0.5 w-4 h-4 accent-slate-900 rounded shrink-0"
            />
          </label>
        </section>

        {/* Density Cutoffs & Weights */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <h2 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
            Density Classification Cutoffs
          </h2>

          {[
            { key: 'moderate' as const, label: 'Moderate starts at (score)' },
            { key: 'heavy' as const, label: 'Heavy starts at (score)' },
            { key: 'severe' as const, label: 'Severe starts at (score)' },
          ].map((item) => (
            <div key={item.key}>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor={`cfg-t-${item.key}`} className="font-medium text-slate-700">
                  {item.label}
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {config.densityThresholds[item.key]}
                </span>
              </div>
              <input
                id={`cfg-t-${item.key}`}
                type="range"
                min={10}
                max={95}
                value={config.densityThresholds[item.key]}
                onChange={(e) => updateThreshold(item.key, Number(e.target.value))}
                className="w-full"
              />
            </div>
          ))}

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Factor Weights</h3>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                Sum: {weightTotal}% (auto-normalized)
              </span>
            </div>

            {[
              { key: 'vehicleCount' as const, label: 'Vehicle count weight' },
              { key: 'roiOccupancy' as const, label: 'ROI occupancy weight' },
              { key: 'queueLength' as const, label: 'Queue length weight' },
              { key: 'slowdownFactor' as const, label: 'Flow slowdown weight' },
            ].map((item) => (
              <div key={item.key}>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor={`cfg-w-${item.key}`} className="font-medium text-slate-700">
                    {item.label}
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(config.densityWeights[item.key] * 100)}%
                  </span>
                </div>
                <input
                  id={`cfg-w-${item.key}`}
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={config.densityWeights[item.key]}
                  onChange={(e) => updateWeight(item.key, Number(e.target.value))}
                  className="w-full"
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
