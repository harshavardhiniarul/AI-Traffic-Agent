import {
  SimulationOverrides,
  SimulationScenarioId,
  SimulationScenarioMeta,
  TrafficSnapshot,
} from '../types/traffic';

export const SIMULATION_SCENARIOS: SimulationScenarioMeta[] = [
  {
    id: 'ambulance_corridor',
    name: 'Ambulance Corridor Crisis',
    themeTag: 'Primary · Emergency Care',
    description:
      'Traffic builds at a hospital junction, an ambulance gets delayed in heavy congestion, then clears after manual diversion.',
    locationName: 'Central Hospital Junction',
    profileId: 'urban_junction',
    cycleLengthTicks: 24,
  },
  {
    id: 'fire_engine_rush',
    name: 'Fire Engine Rush Approach',
    themeTag: 'Primary · Emergency Care',
    description:
      'Moderate city flow transitions into a thickening queue as a fire engine approaches from the north corridor.',
    locationName: 'Market Crossroad North',
    profileId: 'urban_junction',
    cycleLengthTicks: 22,
  },
  {
    id: 'rural_highway_surge',
    name: 'Rural Highway Speed Surge',
    themeTag: 'Supporting · Safer Speeds',
    description:
      'Fast-moving highway traffic escalates into elevated speed indicators, tailgating, and a brief brake wave.',
    locationName: 'NH-44 Rural Stretch KM-18',
    profileId: 'rural_highway',
    cycleLengthTicks: 20,
  },
  {
    id: 'crosswalk_peak',
    name: 'Crosswalk & Two-Wheeler Peak',
    themeTag: 'Supporting · Vulnerable Users',
    description:
      'Peak foot traffic and dense motorcycles create recurring crossing and lateral-conflict risk indicators.',
    locationName: 'Bus Stand Crosswalk',
    profileId: 'crosswalk_zone',
    cycleLengthTicks: 20,
  },
  {
    id: 'normal_cycle',
    name: 'Routine Urban Flow',
    themeTag: 'Baseline · Nominal',
    description:
      'Light-to-moderate oscillating traffic used as a baseline check against false-positive alerts.',
    locationName: 'Civic Avenue East',
    profileId: 'urban_junction',
    cycleLengthTicks: 20,
  },
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(value)));

export function getScenarioMeta(id: SimulationScenarioId): SimulationScenarioMeta {
  return SIMULATION_SCENARIOS.find((s) => s.id === id) ?? SIMULATION_SCENARIOS[0];
}

/**
 * Generates a deterministic simulated TrafficSnapshot for a given scenario and tick.
 * Always tagged sourceMode='SIMULATED' so downstream UI and logs never confuse it
 * with real computer-vision camera detections.
 */
export function generateSimulationSnapshot(
  scenarioId: SimulationScenarioId,
  tick: number,
  overrides: SimulationOverrides = {
    injectAmbulance: false,
    injectFireEngine: false,
    congestionSurge: false,
  }
): TrafficSnapshot {
  const meta = getScenarioMeta(scenarioId);
  const phase = tick % meta.cycleLengthTicks;
  const wave = Math.sin((tick / 4) * Math.PI);

  let car = 6;
  let motorcycle = 3;
  let bus = 1;
  let truck = 0;
  let bicycle = 1;
  let person = 2;
  let ambulance = 0;
  let fire_engine = 0;
  let roiOccupancyPct = 28;
  let queueLength = 3;
  let relativeSpeedIndex = 44;
  let persistenceFrames = 4;
  let emergencyPathBlocked = false;
  let wrongWayDetected = false;
  let unsafeDistanceDetected = false;
  let suddenStopDetected = false;
  let pedestrianCollisionRisk = false;
  let twoWheelerConflictRisk = false;

  if (scenarioId === 'ambulance_corridor') {
    if (phase < 4) {
      car = 8 + phase;
      motorcycle = 4 + Math.floor(phase / 2);
      bus = 1;
      roiOccupancyPct = 36 + phase * 6;
      queueLength = 4 + phase;
      relativeSpeedIndex = 38 - phase * 3;
    } else if (phase < 9) {
      car = 13 + (phase % 3);
      motorcycle = 7 + (phase % 2);
      bus = 2;
      truck = 1;
      person = 4;
      roiOccupancyPct = 76 + (phase - 4) * 3;
      queueLength = 12 + Math.min(4, phase - 4);
      relativeSpeedIndex = 12;
      unsafeDistanceDetected = true;
      suddenStopDetected = phase >= 6;
    } else if (phase < 16) {
      car = 15 - Math.floor((phase - 9) / 3);
      motorcycle = 8 - Math.floor((phase - 9) / 3);
      bus = 2;
      truck = 1;
      person = 5;
      ambulance = 1;
      roiOccupancyPct = phase < 13 ? 88 - (phase - 9) * 2 : 70 - (phase - 13) * 8;
      queueLength = phase < 13 ? 15 : Math.max(8, 13 - (phase - 13) * 2);
      relativeSpeedIndex = phase < 13 ? 8 : 26;
      emergencyPathBlocked = phase < 13;
      unsafeDistanceDetected = phase < 14;
      suddenStopDetected = phase < 12;
      persistenceFrames = 5;
    } else if (phase < 20) {
      car = 8;
      motorcycle = 4;
      bus = 1;
      ambulance = 1;
      roiOccupancyPct = 42 - (phase - 16) * 5;
      queueLength = 5 - (phase - 16);
      relativeSpeedIndex = 36 + (phase - 16) * 3;
      emergencyPathBlocked = false;
    } else {
      car = 6 + Math.round(wave);
      motorcycle = 3;
      roiOccupancyPct = 24 + Math.round(wave * 4);
      queueLength = 2;
      relativeSpeedIndex = 46;
      persistenceFrames = 2;
    }
  } else if (scenarioId === 'fire_engine_rush') {
    if (phase < 5) {
      car = 6 + Math.floor(phase / 2);
      motorcycle = 3;
      roiOccupancyPct = 28 + phase * 4;
      queueLength = 3 + Math.floor(phase / 2);
      relativeSpeedIndex = 42;
    } else if (phase < 12) {
      car = 10 + (phase % 3);
      motorcycle = 6;
      bus = 1;
      truck = 1;
      fire_engine = 1;
      roiOccupancyPct = 52 + (phase - 5) * 5;
      queueLength = 6 + (phase - 5);
      relativeSpeedIndex = Math.max(12, 34 - (phase - 5) * 4);
      emergencyPathBlocked = phase >= 8;
      unsafeDistanceDetected = phase >= 9;
      persistenceFrames = 4;
    } else if (phase < 17) {
      car = 7;
      motorcycle = 4;
      fire_engine = 1;
      roiOccupancyPct = 40 - (phase - 12) * 4;
      queueLength = Math.max(2, 6 - (phase - 12));
      relativeSpeedIndex = 38;
      emergencyPathBlocked = false;
    } else {
      car = 5 + Math.round(Math.abs(wave));
      motorcycle = 2;
      roiOccupancyPct = 22;
      queueLength = 2;
      relativeSpeedIndex = 46;
      persistenceFrames = 2;
    }
  } else if (scenarioId === 'rural_highway_surge') {
    car = 5 + Math.round(Math.abs(wave) * 3);
    motorcycle = 2 + (phase % 2);
    truck = 2;
    bus = phase % 5 === 0 ? 1 : 0;
    bicycle = 0;
    person = phase >= 13 && phase <= 15 ? 1 : 0;
    roiOccupancyPct = 20 + Math.round(Math.abs(wave) * 14);
    queueLength = 1;

    if (phase >= 4 && phase <= 10) {
      relativeSpeedIndex = 78 + (phase - 4) * 3;
      unsafeDistanceDetected = phase >= 6;
      persistenceFrames = 4;
    } else if (phase >= 11 && phase <= 14) {
      relativeSpeedIndex = 62;
      suddenStopDetected = true;
      unsafeDistanceDetected = true;
      wrongWayDetected = phase === 13;
      persistenceFrames = 4;
    } else {
      relativeSpeedIndex = 56 + Math.round(wave * 6);
      persistenceFrames = 2;
    }
  } else if (scenarioId === 'crosswalk_peak') {
    car = 5 + Math.round(Math.abs(wave) * 2);
    motorcycle = 5 + (phase % 4);
    bicycle = 2 + (phase % 2);
    person = 5 + Math.round(Math.abs(wave) * 5);
    bus = phase % 4 === 0 ? 1 : 0;
    roiOccupancyPct = 36 + Math.round(Math.abs(wave) * 24);
    queueLength = 3 + Math.round(Math.abs(wave) * 4);
    relativeSpeedIndex = 34 + (phase >= 5 && phase <= 11 ? 22 : 6);

    if (phase >= 5 && phase <= 11) {
      pedestrianCollisionRisk = true;
      twoWheelerConflictRisk = phase >= 6;
      unsafeDistanceDetected = phase >= 8;
      persistenceFrames = 4;
    } else if (phase >= 12 && phase <= 14) {
      twoWheelerConflictRisk = true;
      persistenceFrames = 3;
    } else {
      persistenceFrames = 2;
    }
  } else {
    // normal_cycle
    car = 4 + Math.round(Math.abs(wave) * 3);
    motorcycle = 2 + (phase % 2);
    bus = phase % 8 === 0 ? 1 : 0;
    truck = 0;
    bicycle = 1;
    person = 1 + (phase % 2);
    roiOccupancyPct = 14 + Math.round(Math.abs(wave) * 16);
    queueLength = 1 + Math.round(Math.abs(wave) * 2);
    relativeSpeedIndex = 42 + Math.round(wave * 6);
    persistenceFrames = 1;
  }

  // Apply live manual simulation injections (clearly tagged SIMULATED)
  if (overrides.congestionSurge) {
    car = clamp(car + 9, 0, 35);
    motorcycle = clamp(motorcycle + 5, 0, 30);
    bus = clamp(bus + 1, 0, 8);
    roiOccupancyPct = clamp(roiOccupancyPct + 40, 0, 98);
    queueLength = clamp(queueLength + 9, 0, 24);
    relativeSpeedIndex = Math.min(relativeSpeedIndex, 14);
    unsafeDistanceDetected = true;
    suddenStopDetected = true;
    persistenceFrames = Math.max(persistenceFrames, 5);
  }

  if (overrides.injectAmbulance) {
    ambulance = Math.max(1, ambulance);
    persistenceFrames = Math.max(persistenceFrames, 5);
    if (roiOccupancyPct >= 55) {
      emergencyPathBlocked = true;
    }
  }

  if (overrides.injectFireEngine) {
    fire_engine = Math.max(1, fire_engine);
    persistenceFrames = Math.max(persistenceFrames, 5);
    if (roiOccupancyPct >= 55) {
      emergencyPathBlocked = true;
    }
  }

  return {
    id: `sim-${scenarioId}-${tick}`,
    timestamp: new Date().toISOString(),
    locationName: meta.locationName,
    sourceMode: 'SIMULATED',
    counts: {
      car: clamp(car, 0, 40),
      motorcycle: clamp(motorcycle, 0, 40),
      bus: clamp(bus, 0, 20),
      truck: clamp(truck, 0, 20),
      bicycle: clamp(bicycle, 0, 20),
      person: clamp(person, 0, 30),
      ambulance: clamp(ambulance, 0, 5),
      fire_engine: clamp(fire_engine, 0, 5),
    },
    roiOccupancyPct: clamp(roiOccupancyPct, 0, 100),
    queueLength: clamp(queueLength, 0, 24),
    emergencyPathBlocked,
    movement: {
      relativeSpeedIndex: clamp(relativeSpeedIndex, 0, 100),
      persistenceFrames,
      wrongWayDetected,
      unsafeDistanceDetected,
      suddenStopDetected,
      pedestrianCollisionRisk,
      twoWheelerConflictRisk,
    },
  };
}
