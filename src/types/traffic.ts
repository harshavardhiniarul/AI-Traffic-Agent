export interface OfficerUser {
  id: string;
  name: string;
  email: string;
  badgeId: string;
  station: string;
}

export type SourceMode = 'VIDEO' | 'WEBCAM';

export type DensityLevel = 'Low' | 'Moderate' | 'Heavy' | 'Severe';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type CameraProfileId = 'urban_junction' | 'rural_highway' | 'crosswalk_zone';

export type EmergencyVehicleType = 'ambulance' | 'fire_engine';

export type ObjectClassKey =
  | 'car'
  | 'motorcycle'
  | 'bus'
  | 'truck'
  | 'bicycle'
  | 'person'
  | 'ambulance'
  | 'fire_engine';

export interface ObjectClassMeta {
  key: ObjectClassKey;
  label: string;
  isEmergency: boolean;
  isVulnerableRoadUser: boolean;
  weight: number;
  note: string;
}

export interface VehicleCounts {
  car: number;
  motorcycle: number;
  bus: number;
  truck: number;
  bicycle: number;
  person: number;
  ambulance: number;
  fire_engine: number;
}

export interface MovementIndicators {
  /** Relative frame-plane speed index (0-100, uncalibrated unless camera is calibrated). */
  relativeSpeedIndex: number;
  /** Number of consecutive frames a risk indicator has persisted (false-alarm debounce). */
  persistenceFrames: number;
  wrongWayDetected: boolean;
  unsafeDistanceDetected: boolean;
  suddenStopDetected: boolean;
  pedestrianCollisionRisk: boolean;
  twoWheelerConflictRisk: boolean;
}

export interface CameraConfig {
  profileId: CameraProfileId;
  profileLabel: string;
  cameraCalibrated: boolean;
  roiVehicleCapacity: number;
  severeQueueLength: number;
  densityThresholds: {
    moderate: number;
    heavy: number;
    severe: number;
  };
  densityWeights: {
    vehicleCount: number;
    roiOccupancy: number;
    queueLength: number;
    slowdownFactor: number;
  };
  overspeedThreshold: number;
  minPersistenceFrames: number;
  stalledFlowThreshold: number;
}

export interface TrafficSnapshot {
  id: string;
  timestamp: string;
  locationName: string;
  sourceMode: SourceMode;
  counts: VehicleCounts;
  roiOccupancyPct: number;
  queueLength: number;
  emergencyPathBlocked: boolean;
  movement: MovementIndicators;
}

export interface DensityBreakdown {
  level: DensityLevel;
  compositeScore: number;
  totalVehicles: number;
  weightedVehicleUnits: number;
  vulnerableUserCount: number;
  countComponent: number;
  occupancyComponent: number;
  queueComponent: number;
  slowdownComponent: number;
  congestionStatus: string;
  roadConditionStatus: string;
}

export interface RiskFactor {
  id: string;
  category: 'emergency' | 'speed' | 'trajectory' | 'proximity' | 'vulnerable_user' | 'congestion';
  title: string;
  severity: RiskLevel;
  points: number;
  observed: string;
  explanation: string;
  debounced: boolean;
}

export interface DecisionResult {
  snapshotId: string;
  timestamp: string;
  sourceMode: SourceMode;
  density: DensityBreakdown;
  riskLevel: RiskLevel;
  riskScore: number;
  isEmergencyPriority: boolean;
  emergencyTypesDetected: EmergencyVehicleType[];
  alertMessage: string;
  explanationSummary: string;
  factors: RiskFactor[];
  recommendedActions: string[];
  limitationsNote: string;
  humanAuthorityNote: string;
}

export interface TestCaseResult {
  id: string;
  group: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  durationMs: number;
}

export type IncidentStatus = 'Open' | 'Acknowledged' | 'Resolved';

export interface IncidentRecord {
  id: string;
  isoTimestamp: string;
  timeLabel: string;
  locationName: string;
  sourceMode: SourceMode;
  riskLevel: RiskLevel;
  riskScore: number;
  densityLevel: DensityLevel;
  densityScore: number;
  totalVehicles: number;
  vulnerableUsers: number;
  isEmergencyPriority: boolean;
  emergencyTypes: EmergencyVehicleType[];
  alertMessage: string;
  explanationSummary: string;
  recommendedActions: string[];
  status: IncidentStatus;
}

export type CorridorClearanceStatus =
  | 'Monitoring'
  | 'Clearance Requested'
  | 'Cleared by Police';

export interface JunctionDefinition {
  id: string;
  name: string;
  shortLabel: string;
  lat: number;
  lng: number;
  profileId: CameraProfileId;
  role: string;
  isHospitalHub?: boolean;
}

export interface LiveJunctionState extends JunctionDefinition {
  hasAnalysis: boolean;
  decision: DecisionResult | null;
  clearanceStatus: CorridorClearanceStatus;
}

export interface EmergencyRouteCorridor {
  id: string;
  name: string;
  vehicleLabel: string;
  points: Array<[number, number]>;
  junctionIds: string[];
}

export interface DetectedObjectBox {
  label: ObjectClassKey;
  confidence: number;
  /** Normalized [ymin, xmin, ymax, xmax] scaled 0..1000. */
  box: [number, number, number, number];
}

export interface TrackedObjectBox extends DetectedObjectBox {
  trackId: number;
  centroidX: number;
  centroidY: number;
  displacementPxNorm: number;
}

export interface FrameAnalysisResponse {
  objects: DetectedObjectBox[];
  roiOccupancyPct: number;
  queueLength: number;
  emergencyPathBlocked: boolean;
  indicators: {
    wrongWaySuspected: boolean;
    unsafeDistanceSuspected: boolean;
    suddenStopSuspected: boolean;
    pedestrianCollisionRisk: boolean;
    twoWheelerConflictRisk: boolean;
  };
  sceneSummary: string;
  sourceMode: SourceMode;
  locationName: string;
  analyzedAt: string;
  processingMs: number;
}

export type PriorityTier = 'P1' | 'P2' | 'P3' | 'P4';

export interface VehiclePriorityItem {
  id: string;
  rank: number;
  objectClass: ObjectClassKey;
  label: string;
  count: number;
  tier: PriorityTier;
  tierLabel: string;
  priorityScore: number;
  preferredAction: string;
  whyPrioritized: string;
  tradeoffExplanation: string;
}

export interface PriorityDecisionPlan {
  leadItem: VehiclePriorityItem | null;
  queue: VehiclePriorityItem[];
  primaryDirective: string;
  overallRationale: string;
  officerChecklist: string[];
}
