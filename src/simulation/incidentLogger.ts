import { DecisionResult, IncidentRecord, RiskLevel } from '../types/traffic';

export const INCIDENT_STORAGE_KEY = 'ai_traffic_guardian_incidents_v1';

const MAX_STORED_INCIDENTS = 150;

const RISK_RANK: Record<RiskLevel, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export interface IncidentLogDecision {
  shouldLog: boolean;
  reason: 'below_threshold' | 'cooldown' | 'new_incident' | 'escalated' | 'emergency';
  record?: IncidentRecord;
}

/**
 * Evaluates whether a DecisionResult should create a new incident record.
 * Uses cooldown debouncing to prevent flooding history every simulation tick,
 * while immediately recording escalations or newly appearing emergency vehicles.
 */
export function evaluateIncidentLog(
  decision: DecisionResult,
  meta: {
    locationName: string;
    scenarioName: string;
    lastLoggedAtMs: number | null;
    lastLoggedRisk: RiskLevel | null;
    lastLoggedEmergency: boolean;
    cooldownMs?: number;
    nowMs?: number;
  }
): IncidentLogDecision {
  const cooldownMs = meta.cooldownMs ?? 8000;
  const nowMs = meta.nowMs ?? Date.now();

  if (decision.riskLevel === 'LOW' && !decision.isEmergencyPriority) {
    return { shouldLog: false, reason: 'below_threshold' };
  }

  const newEmergencyAppeared = decision.isEmergencyPriority && !meta.lastLoggedEmergency;
  const escalated =
    meta.lastLoggedRisk !== null &&
    RISK_RANK[decision.riskLevel] > RISK_RANK[meta.lastLoggedRisk];
  const cooldownExpired =
    meta.lastLoggedAtMs === null || nowMs - meta.lastLoggedAtMs >= cooldownMs;

  if (!newEmergencyAppeared && !escalated && !cooldownExpired) {
    return { shouldLog: false, reason: 'cooldown' };
  }

  const iso = new Date(nowMs).toISOString();
  const timeLabel = new Date(nowMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const record: IncidentRecord = {
    id: `inc-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    isoTimestamp: iso,
    timeLabel,
    locationName: meta.locationName,
    sourceMode: decision.sourceMode,
    isSimulated: decision.isSimulated,
    scenarioName: meta.scenarioName,
    riskLevel: decision.riskLevel,
    riskScore: decision.riskScore,
    densityLevel: decision.density.level,
    densityScore: decision.density.compositeScore,
    totalVehicles: decision.density.totalVehicles,
    vulnerableUsers: decision.density.vulnerableUserCount,
    isEmergencyPriority: decision.isEmergencyPriority,
    emergencyTypes: [...decision.emergencyTypesDetected],
    alertMessage: decision.alertMessage,
    explanationSummary: decision.explanationSummary,
    recommendedActions: [...decision.recommendedActions],
    status: 'Open',
  };

  return {
    shouldLog: true,
    reason: newEmergencyAppeared
      ? 'emergency'
      : escalated
      ? 'escalated'
      : 'new_incident',
    record,
  };
}

export function loadStoredIncidents(): IncidentRecord[] {
  try {
    const raw = window.localStorage.getItem(INCIDENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_STORED_INCIDENTS) as IncidentRecord[];
  } catch {
    return [];
  }
}

export function saveStoredIncidents(records: IncidentRecord[]): void {
  try {
    window.localStorage.setItem(
      INCIDENT_STORAGE_KEY,
      JSON.stringify(records.slice(0, MAX_STORED_INCIDENTS))
    );
  } catch {
    // Ignore storage quota errors gracefully in private browsing contexts.
  }
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeIncidentsToCsv(records: IncidentRecord[]): string {
  const headers = [
    'ID',
    'Timestamp',
    'Location',
    'Source Mode',
    'Simulated',
    'Scenario',
    'Risk Level',
    'Risk Score',
    'Density Level',
    'Density Score',
    'Vehicles',
    'Vulnerable Users',
    'Emergency Priority',
    'Emergency Types',
    'Status',
    'Alert Message',
    'Explanation',
    'Top Recommended Action',
  ];

  const rows = records.map((r) => [
    r.id,
    r.isoTimestamp,
    r.locationName,
    r.sourceMode,
    r.isSimulated,
    r.scenarioName,
    r.riskLevel,
    r.riskScore,
    r.densityLevel,
    r.densityScore,
    r.totalVehicles,
    r.vulnerableUsers,
    r.isEmergencyPriority,
    r.emergencyTypes.join(' / '),
    r.status,
    r.alertMessage,
    r.explanationSummary,
    r.recommendedActions[0] ?? '',
  ]);

  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
