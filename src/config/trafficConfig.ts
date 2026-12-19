import { CameraConfig, CameraProfileId, ObjectClassMeta } from '../types/traffic';

/**
 * Metadata for all 8 target object classes.
 * Honestly documents what pretrained COCO YOLO weights detect out of the box
 * versus what requires custom fine-tuned weights or tagged simulation.
 */
export const OBJECT_CLASS_CATALOG: ObjectClassMeta[] = [
  {
    key: 'car',
    label: 'Car',
    cocoSupported: true,
    isEmergency: false,
    isVulnerableRoadUser: false,
    weight: 1.0,
    note: 'Supported by pretrained COCO YOLO.',
  },
  {
    key: 'motorcycle',
    label: 'Motorcycle',
    cocoSupported: true,
    isEmergency: false,
    isVulnerableRoadUser: true,
    weight: 0.6,
    note: 'Supported by pretrained COCO YOLO; tracked as a vulnerable road user.',
  },
  {
    key: 'bus',
    label: 'Bus',
    cocoSupported: true,
    isEmergency: false,
    isVulnerableRoadUser: false,
    weight: 2.5,
    note: 'Supported by pretrained COCO YOLO; high road-occupancy weight.',
  },
  {
    key: 'truck',
    label: 'Truck',
    cocoSupported: true,
    isEmergency: false,
    isVulnerableRoadUser: false,
    weight: 2.5,
    note: 'Supported by pretrained COCO YOLO; high braking and occupancy weight.',
  },
  {
    key: 'bicycle',
    label: 'Bicycle',
    cocoSupported: true,
    isEmergency: false,
    isVulnerableRoadUser: true,
    weight: 0.4,
    note: 'Supported by pretrained COCO YOLO; tracked as a vulnerable road user.',
  },
  {
    key: 'person',
    label: 'Person',
    cocoSupported: true,
    isEmergency: false,
    isVulnerableRoadUser: true,
    weight: 0,
    note: 'Supported by pretrained COCO YOLO; excluded from vehicle count, used for collision risk.',
  },
  {
    key: 'ambulance',
    label: 'Ambulance',
    cocoSupported: false,
    isEmergency: true,
    isVulnerableRoadUser: false,
    weight: 1.8,
    note: 'Not in standard COCO classes. Uses custom fine-tuned weights or tagged simulation in MVP.',
  },
  {
    key: 'fire_engine',
    label: 'Fire Engine',
    cocoSupported: false,
    isEmergency: true,
    isVulnerableRoadUser: false,
    weight: 2.8,
    note: 'Not in standard COCO classes. Uses custom fine-tuned weights or tagged simulation in MVP.',
  },
];

/**
 * Default camera view profiles so traffic density and risk thresholds
 * remain configurable for different CCTV angles and road environments.
 */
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
    'Single uncalibrated CCTV limitation: Speed and proximity values are relative pixel-plane indicators unless 4-point road homography calibration is configured. Alerts indicate observed risk factors, not guaranteed accidents.',
  emergencyDetection:
    'Pretrained YOLO (COCO) does not include ambulance or fire engine classes. In this MVP, emergency detections come from tagged simulation events or an optional custom fine-tuned model.',
};
