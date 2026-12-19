import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { CAMERA_PROFILES, DEFAULT_PROFILE_ID } from './config/trafficConfig';
import { evaluateTrafficDecision } from './engine';
import { SCENARIO_PRESETS } from './engine/presets';
import { runModuleOneTestSuite } from './engine/testSuite';
import {
  evaluateIncidentLog,
  loadStoredIncidents,
  saveStoredIncidents,
} from './simulation/incidentLogger';
import {
  generateSimulationSnapshot,
  getScenarioMeta,
} from './simulation/trafficSimulation';
import {
  buildLiveJunctionStates,
} from './map/corridorNetwork';
import { ArchitecturePanel } from './components/ArchitecturePanel';
import { CommandMapPanel } from './components/CommandMapPanel';
import { ConfigPanel } from './components/ConfigPanel';
import { DecisionWorkbench } from './components/DecisionWorkbench';
import { IncidentHistoryPanel } from './components/IncidentHistoryPanel';
import { LiveVisionPanel } from './components/LiveVisionPanel';
import { NavView, Sidebar } from './components/Sidebar';
import { SimulationPanel } from './components/SimulationPanel';
import { TestRunnerPanel } from './components/TestRunnerPanel';
import {
  CameraConfig,
  CameraProfileId,
  CorridorClearanceStatus,
  DecisionResult,
  IncidentRecord,
  IncidentStatus,
  RiskLevel,
  SimulationOverrides,
  SimulationScenarioId,
  SimulationTickPoint,
  TestCaseResult,
  TrafficSnapshot,
} from './types/traffic';

const MAX_HISTORY_POINTS = 30;
const LOGGER_COOLDOWN_MS = 8000;

function buildSnapshotFromPreset(presetId: string): TrafficSnapshot {
  const preset = SCENARIO_PRESETS.find((p) => p.id === presetId) ?? SCENARIO_PRESETS[0];
  return {
    id: `snap-${preset.id}`,
    timestamp: new Date().toISOString(),
    ...preset.snapshot,
    counts: { ...preset.snapshot.counts },
    movement: { ...preset.snapshot.movement },
  };
}

function cloneProfile(profileId: CameraProfileId): CameraConfig {
  const source = CAMERA_PROFILES[profileId];
  return {
    ...source,
    densityThresholds: { ...source.densityThresholds },
    densityWeights: { ...source.densityWeights },
  };
}

const EMPTY_OVERRIDES: SimulationOverrides = {
  injectAmbulance: false,
  injectFireEngine: false,
  congestionSurge: false,
};

const VIEW_META: Record<NavView, { module: string; title: string }> = {
  vision: { module: 'Module 4', title: 'Video & Webcam' },
  map: { module: 'Module 3', title: 'Command Map' },
  simulation: { module: 'Module 2', title: 'Live Simulation' },
  incidents: { module: 'Module 2', title: 'Incident History' },
  engine: { module: 'Module 1', title: 'Decision Engine' },
  config: { module: 'Module 1', title: 'Threshold Config' },
  tests: { module: 'Tests', title: 'Test Suite' },
  architecture: { module: 'Docs', title: 'Architecture' },
};

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('vision');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [clearanceMap, setClearanceMap] = useState<Record<string, CorridorClearanceStatus>>({});
  const [latestVisionState, setLatestVisionState] = useState<{
    locationName: string;
    decision: DecisionResult;
  } | null>(null);

  // Shared camera configuration
  const initialScenario = getScenarioMeta('ambulance_corridor');
  const [config, setConfig] = useState<CameraConfig>(() =>
    cloneProfile(initialScenario.profileId ?? DEFAULT_PROFILE_ID)
  );

  // Module 1 manual decision workbench state
  const initialPreset = SCENARIO_PRESETS[0];
  const [activePresetId, setActivePresetId] = useState<string | null>(initialPreset.id);
  const [manualSnapshot, setManualSnapshot] = useState<TrafficSnapshot>(() =>
    buildSnapshotFromPreset(initialPreset.id)
  );

  // Module 2 continuous simulation state
  const [scenarioId, setScenarioId] = useState<SimulationScenarioId>('ambulance_corridor');
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [tick, setTick] = useState(0);
  const [overrides, setOverrides] = useState<SimulationOverrides>(EMPTY_OVERRIDES);

  // Persistent incident log (localStorage)
  const [incidents, setIncidents] = useState<IncidentRecord[]>(() => loadStoredIncidents());
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState(0);

  const lastLogRef = useRef<{
    atMs: number | null;
    risk: RiskLevel | null;
    emergency: boolean;
  }>({ atMs: null, risk: null, emergency: false });

  // Build initial simulation history with 8 warmup ticks so chart is immediately readable
  const [simHistory, setSimHistory] = useState<SimulationTickPoint[]>(() => {
    const initialCfg = cloneProfile(initialScenario.profileId);
    const points: SimulationTickPoint[] = [];
    for (let t = 0; t <= 0; t++) {
      const snap = generateSimulationSnapshot('ambulance_corridor', t, EMPTY_OVERRIDES);
      const dec = evaluateTrafficDecision(snap, initialCfg);
      points.push({
        tick: t,
        timeLabel: `T${t}`,
        densityScore: dec.density.compositeScore,
        riskScore: dec.riskScore,
        totalVehicles: dec.density.totalVehicles,
        roiOccupancyPct: snap.roiOccupancyPct,
        densityLevel: dec.density.level,
        riskLevel: dec.riskLevel,
        isEmergencyPriority: dec.isEmergencyPriority,
      });
    }
    return points;
  });

  // Real automated test suite results
  const [testResults, setTestResults] = useState<TestCaseResult[]>(() =>
    runModuleOneTestSuite()
  );
  const [lastRunAt, setLastRunAt] = useState<string | null>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  useEffect(() => {
    saveStoredIncidents(incidents);
  }, [incidents]);

  const manualDecision = useMemo(
    () => evaluateTrafficDecision(manualSnapshot, config),
    [manualSnapshot, config]
  );

  const simSnapshot = useMemo(
    () => generateSimulationSnapshot(scenarioId, tick, overrides),
    [scenarioId, tick, overrides]
  );

  const simDecision = useMemo(
    () => evaluateTrafficDecision(simSnapshot, config),
    [simSnapshot, config]
  );

  const junctionStates = useMemo(
    () =>
      buildLiveJunctionStates(
        latestVisionState?.locationName ?? simSnapshot.locationName,
        latestVisionState?.decision ?? simDecision,
        clearanceMap
      ),
    [latestVisionState, simSnapshot.locationName, simDecision, clearanceMap]
  );

  const handleVisionAnalysisResult = useCallback(
    (visionSnap: TrafficSnapshot, visionDecision: DecisionResult) => {
      setLatestVisionState({
        locationName: visionSnap.locationName,
        decision: visionDecision,
      });

      const nowMs = Date.now();
      const logCheck = evaluateIncidentLog(visionDecision, {
        locationName: visionSnap.locationName,
        scenarioName: `${visionSnap.sourceMode} Analysis`,
        lastLoggedAtMs: lastLogRef.current.atMs,
        lastLoggedRisk: lastLogRef.current.risk,
        lastLoggedEmergency: lastLogRef.current.emergency,
        cooldownMs: 3000,
        nowMs,
      });

      if (logCheck.shouldLog && logCheck.record) {
        lastLogRef.current = {
          atMs: nowMs,
          risk: visionDecision.riskLevel,
          emergency: visionDecision.isEmergencyPriority,
        };
        setIncidents((prev) => [logCheck.record!, ...prev].slice(0, 150));
      }
    },
    []
  );

  const appendSimulationSample = useCallback(
    (nextTick: number, activeScenarioId: SimulationScenarioId, activeOverrides: SimulationOverrides) => {
      const meta = getScenarioMeta(activeScenarioId);
      const nextSnap = generateSimulationSnapshot(activeScenarioId, nextTick, activeOverrides);
      const nextDecision = evaluateTrafficDecision(nextSnap, config);

      const point: SimulationTickPoint = {
        tick: nextTick,
        timeLabel: `T${nextTick}`,
        densityScore: nextDecision.density.compositeScore,
        riskScore: nextDecision.riskScore,
        totalVehicles: nextDecision.density.totalVehicles,
        roiOccupancyPct: nextSnap.roiOccupancyPct,
        densityLevel: nextDecision.density.level,
        riskLevel: nextDecision.riskLevel,
        isEmergencyPriority: nextDecision.isEmergencyPriority,
      };

      setSimHistory((prev) => [...prev.slice(-(MAX_HISTORY_POINTS - 1)), point]);

      const nowMs = Date.now();
      const logCheck = evaluateIncidentLog(nextDecision, {
        locationName: meta.locationName,
        scenarioName: meta.name,
        lastLoggedAtMs: lastLogRef.current.atMs,
        lastLoggedRisk: lastLogRef.current.risk,
        lastLoggedEmergency: lastLogRef.current.emergency,
        cooldownMs: LOGGER_COOLDOWN_MS,
        nowMs,
      });

      if (logCheck.shouldLog && logCheck.record) {
        lastLogRef.current = {
          atMs: nowMs,
          risk: nextDecision.riskLevel,
          emergency: nextDecision.isEmergencyPriority,
        };
        setIncidents((prev) => [logCheck.record!, ...prev].slice(0, 150));
        setCooldownRemainingSec(Math.ceil(LOGGER_COOLDOWN_MS / 1000));
      }
    },
    [config]
  );

  // Playback timer
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = Math.max(450, Math.round(1100 / speedMultiplier));
    const timer = window.setInterval(() => {
      setTick((prev) => {
        const next = prev + 1;
        appendSimulationSample(next, scenarioId, overrides);
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMultiplier, scenarioId, overrides, appendSimulationSample]);

  // Cooldown countdown ticker (only active while cooldown > 0)
  useEffect(() => {
    if (cooldownRemainingSec <= 0) return;
    const timer = window.setInterval(() => {
      if (lastLogRef.current.atMs === null) {
        setCooldownRemainingSec(0);
        return;
      }
      const left = Math.max(
        0,
        Math.ceil((LOGGER_COOLDOWN_MS - (Date.now() - lastLogRef.current.atMs)) / 1000)
      );
      setCooldownRemainingSec(left);
    }, 500);
    return () => window.clearInterval(timer);
  }, [cooldownRemainingSec]);

  const handleSelectScenario = (nextId: SimulationScenarioId) => {
    const meta = getScenarioMeta(nextId);
    const nextProfile = cloneProfile(meta.profileId);
    setScenarioId(nextId);
    setConfig(nextProfile);
    setOverrides(EMPTY_OVERRIDES);
    setTick(0);
    lastLogRef.current = { atMs: null, risk: null, emergency: false };
    setCooldownRemainingSec(0);

    const firstSnap = generateSimulationSnapshot(nextId, 0, EMPTY_OVERRIDES);
    const firstDec = evaluateTrafficDecision(firstSnap, nextProfile);
    setSimHistory([
      {
        tick: 0,
        timeLabel: 'T0',
        densityScore: firstDec.density.compositeScore,
        riskScore: firstDec.riskScore,
        totalVehicles: firstDec.density.totalVehicles,
        roiOccupancyPct: firstSnap.roiOccupancyPct,
        densityLevel: firstDec.density.level,
        riskLevel: firstDec.riskLevel,
        isEmergencyPriority: firstDec.isEmergencyPriority,
      },
    ]);
  };

  const handleStep = () => {
    const next = tick + 1;
    setTick(next);
    appendSimulationSample(next, scenarioId, overrides);
  };

  const handleResetSimulation = () => {
    setIsPlaying(false);
    handleSelectScenario(scenarioId);
  };

  const handleToggleOverride = (key: keyof SimulationOverrides) => {
    const nextOverrides = { ...overrides, [key]: !overrides[key] };
    setOverrides(nextOverrides);
    // Log immediately if user injects an emergency vehicle
    const nextSnap = generateSimulationSnapshot(scenarioId, tick, nextOverrides);
    const nextDec = evaluateTrafficDecision(nextSnap, config);
    const meta = getScenarioMeta(scenarioId);
    const nowMs = Date.now();
    const logCheck = evaluateIncidentLog(nextDec, {
      locationName: meta.locationName,
      scenarioName: `${meta.name} (Manual Injection)`,
      lastLoggedAtMs: lastLogRef.current.atMs,
      lastLoggedRisk: lastLogRef.current.risk,
      lastLoggedEmergency: lastLogRef.current.emergency,
      cooldownMs: LOGGER_COOLDOWN_MS,
      nowMs,
    });
    if (logCheck.shouldLog && logCheck.record) {
      lastLogRef.current = {
        atMs: nowMs,
        risk: nextDec.riskLevel,
        emergency: nextDec.isEmergencyPriority,
      };
      setIncidents((prev) => [logCheck.record!, ...prev].slice(0, 150));
      setCooldownRemainingSec(Math.ceil(LOGGER_COOLDOWN_MS / 1000));
    }
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setManualSnapshot(buildSnapshotFromPreset(preset.id));
    setConfig(cloneProfile(preset.defaultProfileId));
  };

  const handleUpdateIncidentStatus = (id: string, status: IncidentStatus) => {
    setIncidents((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
  };

  const handleClearIncidents = () => {
    setIncidents([]);
    lastLogRef.current = { atMs: null, risk: null, emergency: false };
    setCooldownRemainingSec(0);
  };

  const handleRunTests = () => {
    setTestResults(runModuleOneTestSuite());
    setLastRunAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  const passedCount = testResults.filter((r) => r.passed).length;
  const activeMeta = VIEW_META[activeView];
  const headerRisk = activeView === 'engine' ? manualDecision.riskLevel : simDecision.riskLevel;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        lastTestSummary={{ passed: passedCount, total: testResults.length }}
        incidentCount={incidents.length}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-5 lg:px-8 h-14 bg-white border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-md text-slate-700 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 whitespace-nowrap">{activeMeta.module}</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {activeMeta.title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {activeView === 'engine'
                ? manualSnapshot.sourceMode
                : activeView === 'vision' && latestVisionState
                ? latestVisionState.decision.sourceMode
                : 'SIMULATED'}{' '}
              ·{' '}
              {activeView === 'vision' && latestVisionState
                ? latestVisionState.decision.riskLevel
                : headerRisk}
            </span>
            <button
              type="button"
              onClick={() => {
                handleRunTests();
                setActiveView('tests');
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Verify Tests
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-5 lg:px-8 py-6">
          {activeView === 'vision' && (
            <LiveVisionPanel
              config={config}
              onSelectProfile={(profileId) => setConfig(cloneProfile(profileId))}
              onAnalysisResult={handleVisionAnalysisResult}
              onOpenIncidents={() => setActiveView('incidents')}
            />
          )}

          {activeView === 'map' && (
            <CommandMapPanel
              junctionStates={junctionStates}
              onUpdateClearance={(junctionId, status) =>
                setClearanceMap((prev) => ({ ...prev, [junctionId]: status }))
              }
              onJumpToSimulation={() => setActiveView('simulation')}
              onOpenIncidents={() => setActiveView('incidents')}
            />
          )}

          {activeView === 'simulation' && (
            <SimulationPanel
              scenarioId={scenarioId}
              isPlaying={isPlaying}
              speedMultiplier={speedMultiplier}
              tick={tick}
              overrides={overrides}
              snapshot={simSnapshot}
              config={config}
              decision={simDecision}
              history={simHistory}
              incidentCount={incidents.length}
              cooldownRemainingSec={cooldownRemainingSec}
              onSelectScenario={handleSelectScenario}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onStep={handleStep}
              onReset={handleResetSimulation}
              onChangeSpeed={setSpeedMultiplier}
              onToggleOverride={handleToggleOverride}
              onClearOverrides={() => setOverrides(EMPTY_OVERRIDES)}
              onOpenIncidents={() => setActiveView('incidents')}
            />
          )}

          {activeView === 'incidents' && (
            <IncidentHistoryPanel
              incidents={incidents}
              onUpdateStatus={handleUpdateIncidentStatus}
              onClearAll={handleClearIncidents}
              onJumpToSimulation={() => setActiveView('simulation')}
            />
          )}

          {activeView === 'engine' && (
            <DecisionWorkbench
              snapshot={manualSnapshot}
              config={config}
              decision={manualDecision}
              activePresetId={activePresetId}
              onSelectPreset={handleSelectPreset}
              onUpdateSnapshot={(next) => {
                setActivePresetId(null);
                setManualSnapshot(next);
              }}
              onSelectProfile={(profileId) => setConfig(cloneProfile(profileId))}
              onResetCurrent={() => handleSelectPreset(activePresetId ?? SCENARIO_PRESETS[0].id)}
            />
          )}

          {activeView === 'config' && (
            <ConfigPanel
              config={config}
              onUpdateConfig={setConfig}
              onSelectProfile={(profileId) => setConfig(cloneProfile(profileId))}
              onResetProfile={() => setConfig(cloneProfile(config.profileId))}
            />
          )}

          {activeView === 'tests' && (
            <TestRunnerPanel
              results={testResults}
              lastRunAt={lastRunAt}
              onRunTests={handleRunTests}
            />
          )}

          {activeView === 'architecture' && <ArchitecturePanel />}
        </main>
      </div>
    </div>
  );
}
