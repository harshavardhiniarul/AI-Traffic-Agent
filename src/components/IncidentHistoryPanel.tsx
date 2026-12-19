import { useState } from 'react';
import {
  Check,
  Download,
  Search,
  Siren,
  Trash2,
} from 'lucide-react';
import {
  serializeIncidentsToCsv,
  triggerFileDownload,
} from '../simulation/incidentLogger';
import { IncidentRecord, IncidentStatus, RiskLevel } from '../types/traffic';

interface IncidentHistoryPanelProps {
  incidents: IncidentRecord[];
  onUpdateStatus: (id: string, status: IncidentStatus) => void;
  onClearAll: () => void;
  onJumpToSimulation: () => void;
}

type RiskFilter = 'ALL' | 'EMERGENCY' | RiskLevel;
type StatusFilter = 'ALL' | IncidentStatus;

const RISK_STYLE: Record<RiskLevel, string> = {
  LOW: 'text-emerald-800',
  MEDIUM: 'text-amber-800',
  HIGH: 'text-orange-800',
  CRITICAL: 'text-red-800',
};

export function IncidentHistoryPanel({
  incidents,
  onUpdateStatus,
  onClearAll,
  onJumpToSimulation,
}: IncidentHistoryPanelProps) {
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const openCount = incidents.filter((i) => i.status === 'Open').length;
  const emergencyCount = incidents.filter((i) => i.isEmergencyPriority).length;
  const criticalCount = incidents.filter((i) => i.riskLevel === 'CRITICAL').length;

  const filtered = incidents.filter((item) => {
    if (riskFilter === 'EMERGENCY' && !item.isEmergencyPriority) return false;
    if (
      riskFilter !== 'ALL' &&
      riskFilter !== 'EMERGENCY' &&
      item.riskLevel !== riskFilter
    ) {
      return false;
    }
    if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const haystack = `${item.locationName} ${item.scenarioName} ${item.alertMessage} ${item.explanationSummary}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const selectedIncident =
    filtered.find((i) => i.id === selectedId) ?? filtered[0] ?? null;

  const handleExportCsv = () => {
    const csv = serializeIncidentsToCsv(filtered);
    triggerFileDownload(csv, 'ai-traffic-guardian-incidents.csv', 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    triggerFileDownload(
      JSON.stringify(filtered, null, 2),
      'ai-traffic-guardian-incidents.json',
      'application/json'
    );
  };

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    onClearAll();
    setConfirmClear(false);
    setSelectedId(null);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Incident History Log
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Debounced alerts saved automatically in this browser when risk reaches <span className="font-mono font-medium text-slate-900">MEDIUM</span> or higher, or when an emergency vehicle appears.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleClearClick}
              disabled={incidents.length === 0}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                confirmClear
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmClear ? 'Confirm Clear' : 'Clear History'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
          <div>
            <p className="text-xs text-slate-500">Total Logged</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {incidents.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Open Alerts</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-700">
              {openCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Emergency Priority</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-700">
              {emergencyCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Critical Severity</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {criticalCount}
            </p>
          </div>
        </div>
      </section>

      {incidents.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="font-display text-base font-semibold text-slate-900">
            No incidents logged yet
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            Start the continuous traffic simulation to automatically capture debounced risk alerts and emergency vehicle priority events.
          </p>
          <button
            type="button"
            onClick={onJumpToSimulation}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Open Live Simulation
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Filtered Table */}
          <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search location, scenario, or alert..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  />
                </div>
                <select
                  aria-label="Filter by incident status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Open">Open</option>
                  <option value="Acknowledged">Acknowledged</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {(['ALL', 'EMERGENCY', 'CRITICAL', 'HIGH', 'MEDIUM'] as RiskFilter[]).map(
                  (rf) => (
                    <button
                      key={rf}
                      type="button"
                      onClick={() => setRiskFilter(rf)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        riskFilter === rf
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {rf === 'ALL'
                        ? 'All'
                        : rf === 'EMERGENCY'
                        ? 'Emergency'
                        : rf}
                    </button>
                  )
                )}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No incidents match the current filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <th className="py-2.5 px-4 whitespace-nowrap">Time</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Severity</th>
                      <th className="py-2.5 px-4">Location & Source</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Density</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filtered.map((item) => {
                      const active = selectedIncident?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedId(item.id)}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {item.timeLabel}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 font-mono font-semibold ${
                                RISK_STYLE[item.riskLevel]
                              }`}
                            >
                              {item.isEmergencyPriority && <Siren className="w-3.5 h-3.5" />}
                              {item.riskLevel}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{item.locationName}</p>
                            <p className="text-[11px] text-slate-500">
                              {item.scenarioName} · {item.sourceMode}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {item.densityLevel} ({item.densityScore})
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                            {item.status}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Detail Inspector */}
          <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
            {selectedIncident ? (
              <div className="space-y-4">
                <div className="pb-3 border-b border-slate-200">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-mono tabular-nums">
                    <span>{selectedIncident.timeLabel}</span>
                    <span>{selectedIncident.sourceMode}</span>
                  </div>
                  <h2 className="mt-1 font-display text-base font-semibold text-slate-900">
                    {selectedIncident.locationName}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {selectedIncident.scenarioName}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Risk Level</span>
                    <span
                      className={`font-mono font-semibold ${RISK_STYLE[selectedIncident.riskLevel]}`}
                    >
                      {selectedIncident.riskLevel} ({selectedIncident.riskScore} pts)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Density</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {selectedIncident.densityLevel} ({selectedIncident.densityScore})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Vehicles</span>
                    <span className="font-mono text-slate-900">
                      {selectedIncident.totalVehicles}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Vulnerable Users</span>
                    <span className="font-mono text-slate-900">
                      {selectedIncident.vulnerableUsers}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Alert & Explanation
                  </p>
                  <p className="text-xs text-slate-800 leading-relaxed">
                    {selectedIncident.alertMessage}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {selectedIncident.explanationSummary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Recommended Actions
                  </p>
                  <ol className="space-y-1.5 text-xs text-slate-700">
                    {selectedIncident.recommendedActions.map((act, idx) => (
                      <li key={act} className="flex gap-2">
                        <span className="font-mono tabular-nums text-slate-400">
                          0{idx + 1}.
                        </span>
                        <span>{act}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                  {selectedIncident.status !== 'Acknowledged' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(selectedIncident.id, 'Acknowledged')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Acknowledge
                    </button>
                  )}
                  {selectedIncident.status !== 'Resolved' && (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(selectedIncident.id, 'Resolved')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Select an incident row to inspect details.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
