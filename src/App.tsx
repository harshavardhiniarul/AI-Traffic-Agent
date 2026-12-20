import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Menu } from 'lucide-react';
import { CAMERA_PROFILES, DEFAULT_PROFILE_ID } from './config/trafficConfig';
import { runSystemTestSuite } from './engine/testSuite';
import {
  evaluateIncidentLog,
  loadStoredIncidents,
  saveStoredIncidents,
} from './services/incidentLogger';
import { buildLiveJunctionStates } from './map/corridorNetwork';
import { ArchitecturePanel } from './components/ArchitecturePanel';
import { CommandMapPanel } from './components/CommandMapPanel';
import { ConfigPanel } from './components/ConfigPanel';
import { IncidentHistoryPanel } from './components/IncidentHistoryPanel';
import { LoginPage } from './components/LoginPage';
import { NavView, Sidebar } from './components/Sidebar';
import { TestRunnerPanel } from './components/TestRunnerPanel';
import { VideoAnalyzerPanel } from './components/VideoAnalyzerPanel';
import {
  CameraConfig,
  CameraProfileId,
  CorridorClearanceStatus,
  DecisionResult,
  IncidentRecord,
  IncidentStatus,
  OfficerUser,
  RiskLevel,
  TestCaseResult,
  TrafficSnapshot,
} from './types/traffic';

const LOGGER_COOLDOWN_MS = 3000;

function cloneProfile(profileId: CameraProfileId): CameraConfig {
  const source = CAMERA_PROFILES[profileId];
  return {
    ...source,
    densityThresholds: { ...source.densityThresholds },
    densityWeights: { ...source.densityWeights },
  };
}

const VIEW_META: Record<NavView, { section: string; title: string }> = {
  analyzer: { section: 'Operations', title: 'Video Analyzer' },
  map: { section: 'Operations', title: 'Corridor Map' },
  incidents: { section: 'Operations', title: 'Incidents' },
  config: { section: 'Configuration', title: 'Thresholds' },
  tests: { section: 'Verification', title: 'System Tests' },
  architecture: { section: 'Reference', title: 'System Guide' },
};

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<OfficerUser | null>(null);

  const [activeView, setActiveView] = useState<NavView>('analyzer');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [config, setConfig] = useState<CameraConfig>(() =>
    cloneProfile(DEFAULT_PROFILE_ID)
  );
  const [clearanceMap, setClearanceMap] = useState<Record<string, CorridorClearanceStatus>>({});
  const [analyzedByLocation, setAnalyzedByLocation] = useState<Record<string, DecisionResult>>({});
  const [latestDecision, setLatestDecision] = useState<DecisionResult | null>(null);

  const [incidents, setIncidents] = useState<IncidentRecord[]>(() => loadStoredIncidents());
  const lastLogRef = useRef<{
    atMs: number | null;
    risk: RiskLevel | null;
    emergency: boolean;
  }>({ atMs: null, risk: null, emergency: false });

  const [testResults, setTestResults] = useState<TestCaseResult[]>(() =>
    runSystemTestSuite()
  );
  const [lastRunAt, setLastRunAt] = useState<string | null>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  // Verify active authenticated session on initial mount
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as { user?: OfficerUser | null };
        return data.user ?? null;
      })
      .catch(() => null)
      .then((authenticatedUser) => {
        if (!active) return;
        setUser(authenticatedUser);
        setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveStoredIncidents(incidents);
  }, [incidents]);

  const junctionStates = useMemo(
    () => buildLiveJunctionStates(analyzedByLocation, clearanceMap),
    [analyzedByLocation, clearanceMap]
  );

  const handleAnalysisResult = useCallback(
    (visionSnap: TrafficSnapshot, visionDecision: DecisionResult) => {
      setLatestDecision(visionDecision);
      setAnalyzedByLocation((prev) => ({
        ...prev,
        [visionSnap.locationName]: visionDecision,
      }));

      const nowMs = Date.now();
      const logCheck = evaluateIncidentLog(visionDecision, {
        locationName: visionSnap.locationName,
        lastLoggedAtMs: lastLogRef.current.atMs,
        lastLoggedRisk: lastLogRef.current.risk,
        lastLoggedEmergency: lastLogRef.current.emergency,
        cooldownMs: LOGGER_COOLDOWN_MS,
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

  const handleUpdateIncidentStatus = (id: string, status: IncidentStatus) => {
    setIncidents((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
  };

  const handleClearIncidents = () => {
    setIncidents([]);
    lastLogRef.current = { atMs: null, risk: null, emergency: false };
  };

  const handleRunTests = () => {
    setTestResults(runSystemTestSuite());
    setLastRunAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local auth state even if network request fails.
    }
    setUser(null);
    setActiveView('analyzer');
    setMobileOpen(false);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="inline-flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-slate-900" />
          <span>Checking officer session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onAuthenticated={(nextUser) => setUser(nextUser)} />;
  }

  const passedCount = testResults.filter((r) => r.passed).length;
  const activeMeta = VIEW_META[activeView];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        lastTestSummary={{ passed: passedCount, total: testResults.length }}
        incidentCount={incidents.length}
        user={user}
        onLogout={() => void handleLogout()}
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
              <span className="text-slate-500 whitespace-nowrap">{activeMeta.section}</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {activeMeta.title}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs font-mono text-slate-500 whitespace-nowrap">
              {latestDecision
                ? `${latestDecision.sourceMode} · ${latestDecision.riskLevel}`
                : 'Awaiting Video'}
            </span>
            <button
              type="button"
              onClick={() => {
                handleRunTests();
                setActiveView('tests');
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              System Tests
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-5 lg:px-8 py-6">
          {activeView === 'analyzer' && (
            <VideoAnalyzerPanel
              config={config}
              clearanceMap={clearanceMap}
              onSelectProfile={(profileId) => setConfig(cloneProfile(profileId))}
              onUpdateClearance={(junctionId, status) =>
                setClearanceMap((prev) => ({ ...prev, [junctionId]: status }))
              }
              onAnalysisResult={handleAnalysisResult}
              onOpenMap={() => setActiveView('map')}
              onOpenIncidents={() => setActiveView('incidents')}
            />
          )}

          {activeView === 'map' && (
            <CommandMapPanel
              junctionStates={junctionStates}
              onUpdateClearance={(junctionId, status) =>
                setClearanceMap((prev) => ({ ...prev, [junctionId]: status }))
              }
              onOpenAnalyzer={() => setActiveView('analyzer')}
              onOpenIncidents={() => setActiveView('incidents')}
            />
          )}

          {activeView === 'incidents' && (
            <IncidentHistoryPanel
              incidents={incidents}
              onUpdateStatus={handleUpdateIncidentStatus}
              onClearAll={handleClearIncidents}
              onOpenAnalyzer={() => setActiveView('analyzer')}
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
