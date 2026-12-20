import { CameraConfig, CameraProfileId, ObjectClassMeta } from '../types/traffic';

export const OBJECT_CLASS_CATALOG: ObjectClassMeta[] = [
  {
    key: 'car',
    label: 'Car',
    isEmergency: false,
    isVulnerableRoadUser: false,
    weight: 1.0,
    note: 'Standard passenger vehicle (P4 priority).',
  },
  {
    key: 'motorcycle',
    label: 'Motorcycle',
    isEmergency: false,
    isVulnerableRoadUser: true,
    weight: 0.6,
    note: 'Vulnerable two-wheeler (P2 priority).',
  },
  {
    key: 'bus',
    label: 'Bus',
    isEmergency: false,
    isVulnerableRoadUser: false,
    weight: 2.5,
    note: 'High passenger occupancy and road-occupancy weight (P3 priority).',
  },
  {
    key: 'truck',
    label: 'Truck',
    isEmergency: false,
    isVulnerableRoadUser: false,
    weight: 2.5,
    note: 'Heavy vehicle with longer braking distance (P3 priority).',
  },
  {
    key: 'bicycle',
    label: 'Bicycle',
    isEmergency: false,
    isVulnerableRoadUser: true,
    weight: 0.4,
    note: 'Vulnerable two-wheeler (P2 priority).',
  },
  {
    key: 'person',
    label: 'Person',
    isEmergency: false,
    isVulnerableRoadUser: true,
    weight: 0,
    note: 'Excluded from vehicle count; prioritized as pedestrian safety (P2).',
  },
  {
    key: 'ambulance',
    label: 'Ambulance',
    isEmergency: true,
    isVulnerableRoadUser: false,
    weight: 1.8,
    note: 'Critical medical emergency vehicle (P1 highest priority).',
  },
  {
    key: 'fire_engine',
    label: 'Fire Engine',
    isEmergency: true,
    isVulnerableRoadUser: false,
    weight: 2.8,
    note: 'Critical fire and rescue emergency vehicle (P1 highest priority).',
  },
];

export const CAMERA_PROFILES: Record<CameraProfileId, CameraConfig> = {
  urban_junction: {
    profileId: 'urban_junction',
    profileLabel: 'Urban Junction',
    cameraCalibrated: false,
    roiVehicleCapacity: 24,
    severeQueueLength: 14,
    densityThresholds: {
      moderate: 30,
      heavy: 58,
      severe: 80,
    },
    densityWeights: {
      vehicleCount: 0.25,
      roiOccupancy: 0.35,
      queueLength: 0.25,
      slowdownFactor: 0.15,
    },
    overspeedThreshold: 68,
    minPersistenceFrames: 3,
    stalledFlowThreshold: 18,
  },
  rural_highway: {
    profileId: 'rural_highway',
    profileLabel: 'Rural Highway',
    cameraCalibrated: false,
    roiVehicleCapacity: 18,
    severeQueueLength: 10,
    densityThresholds: {
      moderate: 25,
      heavy: 52,
      severe: 76,
    },
    densityWeights: {
      vehicleCount: 0.25,
      roiOccupancy: 0.3,
      queueLength: 0.2,
      slowdownFactor: 0.25,
    },
    overspeedThreshold: 72,
    minPersistenceFrames: 2,
    stalledFlowThreshold: 22,
  },
  crosswalk_zone: {
    profileId: 'crosswalk_zone',
    profileLabel: 'Crosswalk / Two-Wheeler Zone',
    cameraCalibrated: false,
    roiVehicleCapacity: 16,
    severeQueueLength: 9,
    densityThresholds: {
      moderate: 28,
      heavy: 55,
      severe: 78,
    },
    densityWeights: {
      vehicleCount: 0.2,
      roiOccupancy: 0.35,
      queueLength: 0.25,
      slowdownFactor: 0.2,
    },
    overspeedThreshold: 50,
    minPersistenceFrames: 2,
    stalledFlowThreshold: 15,
  },
};

export const DEFAULT_PROFILE_ID: CameraProfileId = 'urban_junction';

export const SYSTEM_DISCLAIMERS = {
  humanAuthority:
    'Decision-support only: AI Traffic Guardian does not autonomously control public traffic signals. Final operational decisions remain with authorized traffic police personnel.',
  uncalibratedCamera:
    'Single uncalibrated camera note: Speed and spacing values are relative frame-plane estimates unless road homography calibration is configured. Alerts reflect observed risk indicators, not guaranteed accidents.',
};
