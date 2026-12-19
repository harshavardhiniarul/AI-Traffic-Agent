import { CAMERA_PROFILES } from '../config/trafficConfig';
import { evaluateTrafficDecision } from '../engine';
import {
  CorridorClearanceStatus,
  DecisionResult,
  EmergencyRouteCorridor,
  JunctionDefinition,
  LiveJunctionState,
  TrafficSnapshot,
} from '../types/traffic';

/**
 * Illustrative demo corridor coordinates (OpenStreetMap tiles).
 * Coordinates represent a realistic city-to-highway emergency corridor layout
 * for hackathon demonstration and are explicitly marked SIMULATED.
 */
export const DEMO_JUNCTIONS: JunctionDefinition[] = [
  {
    id: 'central_hospital',
    name: 'Central Hospital Junction',
    shortLabel: 'J1 · Hospital',
    lat: 13.0604,
    lng: 80.2496,
    profileId: 'urban_junction',
    role: 'Primary Emergency Care receiving junction',
    isHospitalHub: true,
  },
  {
    id: 'market_north',
    name: 'Market Crossroad North',
    shortLabel: 'J2 · Market N',
    lat: 13.0732,
    lng: 80.2584,
    profileId: 'urban_junction',
    role: 'High-volume commercial approach junction',
  },
  {
    id: 'bus_stand_crosswalk',
    name: 'Bus Stand Crosswalk',
    shortLabel: 'J3 · Crosswalk',
    lat: 13.0668,
    lng: 80.2371,
    profileId: 'crosswalk_zone',
    role: 'Dense pedestrian and two-wheeler zone',
  },
  {
    id: 'civic_ave_east',
    name: 'Civic Avenue East',
    shortLabel: 'J4 · Civic E',
    lat: 13.0539,
    lng: 80.2642,
    profileId: 'urban_junction',
    role: 'Alternative bypass and diversion corridor',
  },
  {
    id: 'nh44_rural',
    name: 'NH-44 Rural Stretch KM-18',
    shortLabel: 'J5 · Highway',
    lat: 13.0815,
    lng: 80.2248,
    profileId: 'rural_highway',
    role: 'High-speed highway feeder approaching city',
  },
];

export const EMERGENCY_CORRIDORS: EmergencyRouteCorridor[] = [
  {
    id: 'ambulance_to_hospital',
    name: 'Highway → Hospital Priority Corridor',
    vehicleLabel: 'Ambulance Corridor',
    points: [
      [13.0815, 80.2248],
      [13.0668, 80.2371],
      [13.0604, 80.2496],
    ],
    junctionIds: ['nh44_rural', 'bus_stand_crosswalk', 'central_hospital'],
  },
  {
    id: 'fire_engine_corridor',
    name: 'Civic Bypass → Market North Corridor',
    vehicleLabel: 'Fire Engine Corridor',
    points: [
      [13.0539, 80.2642],
      [13.0604, 80.2496],
      [13.0732, 80.2584],
    ],
    junctionIds: ['civic_ave_east', 'central_hospital', 'market_north'],
  },
];

function buildBaselineSnapshot(junction: JunctionDefinition): TrafficSnapshot {
  const base =
    junction.id === 'bus_stand_crosswalk'
      ? { car: 5, motorcycle: 4, bus: 1, truck: 0, bicycle: 2, person: 5, roi: 42, queue: 4, speed: 34 }
      : junction.id === 'nh44_rural'
      ? { car: 5, motorcycle: 2, bus: 0, truck: 2, bicycle: 0, person: 0, roi: 24, queue: 1, speed: 62 }
      : junction.id === 'market_north'
      ? { car: 8, motorcycle: 4, bus: 1, truck: 0, bicycle: 1, person: 3, roi: 46, queue: 5, speed: 32 }
      : { car: 5, motorcycle: 2, bus: 0, truck: 0, bicycle: 1, person: 1, roi: 22, queue: 2, speed: 44 };

  return {
    id: `map-base-${junction.id}`,
    timestamp: new Date().toISOString(),
    locationName: junction.name,
    sourceMode: 'SIMULATED',
    counts: {
      car: base.car,
      motorcycle: base.motorcycle,
      bus: base.bus,
      truck: base.truck,
      bicycle: base.bicycle,
      person: base.person,
      ambulance: 0,
      fire_engine: 0,
    },
    roiOccupancyPct: base.roi,
    queueLength: base.queue,
    emergencyPathBlocked: false,
    movement: {
      relativeSpeedIndex: base.speed,
      persistenceFrames: 2,
      wrongWayDetected: false,
      unsafeDistanceDetected: false,
      suddenStopDetected: false,
      pedestrianCollisionRisk: false,
      twoWheelerConflictRisk: false,
    },
  };
}

/**
 * Merges the live active simulation decision into its matching map junction and
 * evaluates baseline conditions for neighboring junctions via the Module 1 engine.
 */
export function buildLiveJunctionStates(
  activeLocationName: string,
  activeDecision: DecisionResult,
  clearanceMap: Record<string, CorridorClearanceStatus>
): LiveJunctionState[] {
  return DEMO_JUNCTIONS.map((junction) => {
    const isMatch =
      junction.name.toLowerCase() === activeLocationName.toLowerCase();
    const decision = isMatch
      ? activeDecision
      : evaluateTrafficDecision(
          buildBaselineSnapshot(junction),
          CAMERA_PROFILES[junction.profileId]
        );

    return {
      ...junction,
      isActiveSimulatedNode: isMatch,
      decision,
      clearanceStatus: clearanceMap[junction.id] ?? 'Monitoring',
    };
  });
}

/**
 * Determines which emergency approach corridor polyline should highlight on the map.
 */
export function getActiveEmergencyCorridors(
  junctionStates: LiveJunctionState[]
): EmergencyRouteCorridor[] {
  const active: EmergencyRouteCorridor[] = [];
  const hasAmbulance = junctionStates.some((j) =>
    j.decision.emergencyTypesDetected.includes('ambulance')
  );
  const hasFire = junctionStates.some((j) =>
    j.decision.emergencyTypesDetected.includes('fire_engine')
  );

  if (hasAmbulance) {
    active.push(EMERGENCY_CORRIDORS[0]);
  }
  if (hasFire) {
    active.push(EMERGENCY_CORRIDORS[1]);
  }
  return active;
}
