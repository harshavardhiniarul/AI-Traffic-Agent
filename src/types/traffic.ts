export type SourceMode = 'VIDEO' | 'WEBCAM' | 'SIMULATED';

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
  cocoSupported: boolean;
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
  /** Indicator that a vehicle is moving opposite to configured lane flow. */
  wrongWayDetected: boolean;
  /** Indicator that vehicle spacing is below the safe relative threshold. */
  unsafeDistanceDetected: boolean;
  /** Indicator of abrupt deceleration / stationary obstruction in an active lane. */
  suddenStopDetected: boolean;
  /** Indicator of pedestrian path overlapping moving vehicle trajectories. */
  pedestrianCollisionRisk: boolean;
  /** Indicator of close lateral conflict involving a motorcycle or bicycle. */
  twoWheelerConflictRisk: boolean;
}

export interface CameraConfig {
  profileId: CameraProfileId;
  profileLabel: string;
  cameraCalibrated: boolean;
  /** Expected max passenger-car-equivalent units in the configured ROI before saturation. */
  roiVehicleCapacity: number;
  /** Average queue length (meters-equivalent or vehicle slots) representing severe queue buildup. */
  severeQueueLength: number;
  /** ROI occupancy % thresholds for density classes. */
  densityThresholds: {
    moderate: number;
    heavy: number;
    severe: number;
  };
  /** Relative weights used in density scoring (sum normalized inside engine). */
  densityWeights: {
    vehicleCount: number;
    roiOccupancy: number;
    queueLength: number;
    slowdownFactor: number;
  };
  /** Relative speed index threshold above which an overspeed indicator triggers. */
  overspeedThreshold: number;
  /** Minimum consecutive frames required before a movement risk indicator becomes active. */
  minPersistenceFrames: number;
  /** Relative speed index below which an active lane is treated as stalled/slowed. */
  stalledFlowThreshold: number;
}

export interface TrafficSnapshot {
  id: string;
  timestamp: string;
  locationName: string;
  sourceMode: SourceMode;
  counts: VehicleCounts;
  /** Percentage of defined road-region-of-interest polygon occupied by vehicles (0-100). */
  roiOccupancyPct: number;
  /** Estimated vehicle queue length in vehicle-equivalent slots behind the stop line. */
  queueLength: number;
  /** Whether an emergency vehicle path appears obstructed by surrounding congestion. */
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
  isSimulated: boolean;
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

export interface ScenarioPreset {
  id: string;
  name: string;
  themeTag: string;
  description: string;
  defaultProfileId: CameraProfileId;
  snapshot: Omit<TrafficSnapshot, 'id' | 'timestamp'>;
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

export type SimulationScenarioId =
  | 'ambulance_corridor'
  | 'fire_engine_rush'
  | 'rural_highway_surge'
  | 'crosswalk_peak'
  | 'normal_cycle';

export interface SimulationScenarioMeta {
  id: SimulationScenarioId;
  name: string;
  themeTag: string;
  description: string;
  locationName: string;
  profileId: CameraProfileId;
  cycleLengthTicks: number;
}

export interface SimulationOverrides {
  injectAmbulance: boolean;
  injectFireEngine: boolean;
  congestionSurge: boolean;
}

export interface SimulationTickPoint {
  tick: number;
  timeLabel: string;
  densityScore: number;
  riskScore: number;
  totalVehicles: number;
  roiOccupancyPct: number;
  densityLevel: DensityLevel;
  riskLevel: RiskLevel;
  isEmergencyPriority: boolean;
}

export type IncidentStatus = 'Open' | 'Acknowledged' | 'Resolved';

export interface IncidentRecord {
  id: string;
  isoTimestamp: string;
  timeLabel: string;
  locationName: string;
  sourceMode: SourceMode;
  isSimulated: boolean;
  scenarioName: string;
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
  isActiveSimulatedNode: boolean;
  decision: DecisionResult;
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
  sourceMode: 'VIDEO' | 'WEBCAM';
  locationName: string;
  analyzedAt: string;
  processingMs: number;
}



