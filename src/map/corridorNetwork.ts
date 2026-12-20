import {
  CorridorClearanceStatus,
  DecisionResult,
  EmergencyRouteCorridor,
  JunctionDefinition,
  LiveJunctionState,
} from '../types/traffic';

/**
 * Monitored corridor junctions.
 * Junctions display real analysis data strictly after a video/webcam frame
 * is analyzed for that location — zero fabricated baseline counts.
 */
export const CORRIDOR_JUNCTIONS: JunctionDefinition[] = [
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
    role: 'Commercial approach junction',
  },
  {
    id: 'bus_stand_crosswalk',
    name: 'Bus Stand Crosswalk',
    shortLabel: 'J3 · Crosswalk',
    lat: 13.0668,
    lng: 80.2371,
    profileId: 'crosswalk_zone',
    role: 'Pedestrian and two-wheeler zone',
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
    role: 'Highway feeder approaching city',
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

export function buildLiveJunctionStates(
  analyzedByLocation: Record<string, DecisionResult>,
  clearanceMap: Record<string, CorridorClearanceStatus>
): LiveJunctionState[] {
  return CORRIDOR_JUNCTIONS.map((junction) => {
    const decision = analyzedByLocation[junction.name] ?? null;
    return {
      ...junction,
      hasAnalysis: decision !== null,
      decision,
      clearanceStatus: clearanceMap[junction.id] ?? 'Monitoring',
    };
  });
}

export function getActiveEmergencyCorridors(
  junctionStates: LiveJunctionState[]
): EmergencyRouteCorridor[] {
  const active: EmergencyRouteCorridor[] = [];
  const hasAmbulance = junctionStates.some((j) =>
    j.decision?.emergencyTypesDetected.includes('ambulance')
  );
  const hasFire = junctionStates.some((j) =>
    j.decision?.emergencyTypesDetected.includes('fire_engine')
  );

  if (hasAmbulance) active.push(EMERGENCY_CORRIDORS[0]);
  if (hasFire) active.push(EMERGENCY_CORRIDORS[1]);
  return active;
}
