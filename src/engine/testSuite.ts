import { CAMERA_PROFILES } from '../config/trafficConfig';
import { TestCaseResult, TrafficSnapshot } from '../types/traffic';
import {
  aggregateCountsFromDetections,
  assignSimpleTrackIds,
  frameAnalysisToSnapshot,
} from '../vision/frameAdapter';
import {
  buildLiveJunctionStates,
  getActiveEmergencyCorridors,
} from '../map/corridorNetwork';
import {
  evaluateIncidentLog,
  serializeIncidentsToCsv,
} from '../services/incidentLogger';
import {
  analyzeTrafficDensity,
  buildPriorityDecisionPlan,
  countTotalVehicles,
  countVulnerableUsers,
  evaluateTrafficDecision,
} from './index';

function makeSnapshot(overrides: Partial<TrafficSnapshot> = {}): TrafficSnapshot {
  const baseCounts = {
    car: 4,
    motorcycle: 2,
    bus: 0,
    truck: 0,
    bicycle: 0,
    person: 0,
    ambulance: 0,
    fire_engine: 0,
  };
  const baseMovement = {
    relativeSpeedIndex: 42,
    persistenceFrames: 4,
    wrongWayDetected: false,
    unsafeDistanceDetected: false,
    suddenStopDetected: false,
    pedestrianCollisionRisk: false,
    twoWheelerConflictRisk: false,
  };

  return {
    id: 'test-snap',
    timestamp: '2026-12-18T10:00:00Z',
    locationName: 'Central Hospital Junction',
    sourceMode: 'VIDEO',
    roiOccupancyPct: 20,
    queueLength: 1,
    emergencyPathBlocked: false,
    ...overrides,
    counts: {
      ...baseCounts,
      ...(overrides.counts ?? {}),
    },
    movement: {
      ...baseMovement,
      ...(overrides.movement ?? {}),
    },
  };
}

function runCase(
  id: string,
  group: string,
  name: string,
  fn: () => { passed: boolean; expected: string; actual: string }
): TestCaseResult {
  const start = performance.now();
  try {
    const res = fn();
    return {
      id,
      group,
      name,
      passed: res.passed,
      expected: res.expected,
      actual: res.actual,
      durationMs: Number((performance.now() - start).toFixed(2)),
    };
  } catch (err) {
    return {
      id,
      group,
      name,
      passed: false,
      expected: 'No runtime error',
      actual: err instanceof Error ? err.message : String(err),
      durationMs: Number((performance.now() - start).toFixed(2)),
    };
  }
}

/**
 * Executes real unit tests against the decision engine, density analyzer,
 * incident logger, corridor map sync, frame adapter, and priority ranking.
 */
export function runSystemTestSuite(): TestCaseResult[] {
  const urban = CAMERA_PROFILES.urban_junction;
  const highway = CAMERA_PROFILES.rural_highway;
  const crosswalk = CAMERA_PROFILES.crosswalk_zone;

  return [
    runCase('cnt-01', 'Vehicle Counting', 'Excludes pedestrians from total vehicle count', () => {
      const snap = makeSnapshot({
        counts: { car: 3, motorcycle: 2, bus: 1, truck: 0, bicycle: 1, person: 5, ambulance: 0, fire_engine: 0 },
      });
      const actual = countTotalVehicles(snap.counts);
      return { passed: actual === 7, expected: '7 vehicles (5 persons excluded)', actual: `${actual} vehicles` };
    }),
    runCase('cnt-02', 'Vehicle Counting', 'Counts vulnerable road users (persons + two-wheelers)', () => {
      const snap = makeSnapshot({
        counts: { car: 4, motorcycle: 3, bus: 0, truck: 0, bicycle: 2, person: 4, ambulance: 0, fire_engine: 0 },
      });
      const actual = countVulnerableUsers(snap.counts);
      return { passed: actual === 9, expected: '9 vulnerable users', actual: `${actual} vulnerable users` };
    }),
    runCase('den-01', 'Density Analysis', 'Classifies free-flow low occupancy road as Low', () => {
      const snap = makeSnapshot({
        counts: { car: 3, motorcycle: 1, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 0, fire_engine: 0 },
        roiOccupancyPct: 12,
        queueLength: 1,
        movement: { relativeSpeedIndex: 48, persistenceFrames: 1, wrongWayDetected: false, unsafeDistanceDetected: false, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const res = analyzeTrafficDensity(snap, urban);
      return { passed: res.level === 'Low', expected: 'Low', actual: `${res.level} (${res.compositeScore}/100)` };
    }),
    runCase('den-02', 'Density Analysis', 'Classifies congested junction with heavy vehicles as Severe', () => {
      const snap = makeSnapshot({
        counts: { car: 14, motorcycle: 6, bus: 2, truck: 2, bicycle: 0, person: 2, ambulance: 0, fire_engine: 0 },
        roiOccupancyPct: 88,
        queueLength: 15,
        movement: { relativeSpeedIndex: 6, persistenceFrames: 5, wrongWayDetected: false, unsafeDistanceDetected: true, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const res = analyzeTrafficDensity(snap, urban);
      return { passed: res.level === 'Severe', expected: 'Severe', actual: `${res.level} (${res.compositeScore}/100)` };
    }),
    runCase('den-03', 'Density Analysis', 'Does not classify empty slow road as congested', () => {
      const snap = makeSnapshot({
        counts: { car: 0, motorcycle: 0, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 0, fire_engine: 0 },
        roiOccupancyPct: 0,
        queueLength: 0,
        movement: { relativeSpeedIndex: 0, persistenceFrames: 1, wrongWayDetected: false, unsafeDistanceDetected: false, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const res = analyzeTrafficDensity(snap, urban);
      return {
        passed: res.level === 'Low' && res.slowdownComponent === 0,
        expected: 'Low with slowdownComponent 0',
        actual: `${res.level} with slowdownComponent ${res.slowdownComponent}`,
      };
    }),
    runCase('emg-01', 'Emergency Priority', 'Escalates blocked ambulance in heavy traffic to CRITICAL', () => {
      const snap = makeSnapshot({
        counts: { car: 12, motorcycle: 5, bus: 2, truck: 1, bicycle: 0, person: 1, ambulance: 1, fire_engine: 0 },
        roiOccupancyPct: 82,
        queueLength: 13,
        emergencyPathBlocked: true,
        movement: { relativeSpeedIndex: 10, persistenceFrames: 4, wrongWayDetected: false, unsafeDistanceDetected: false, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const decision = evaluateTrafficDecision(snap, urban);
      return {
        passed: decision.isEmergencyPriority && decision.riskLevel === 'CRITICAL',
        expected: 'isEmergencyPriority=true and CRITICAL',
        actual: `isEmergencyPriority=${decision.isEmergencyPriority} and ${decision.riskLevel}`,
      };
    }),
    runCase('emg-02', 'Emergency Priority', 'Triggers HIGH priority when fire engine approaches clear road', () => {
      const snap = makeSnapshot({
        counts: { car: 3, motorcycle: 1, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 0, fire_engine: 1 },
        roiOccupancyPct: 22,
        queueLength: 1,
        emergencyPathBlocked: false,
      });
      const decision = evaluateTrafficDecision(snap, urban);
      return {
        passed:
          decision.isEmergencyPriority &&
          decision.emergencyTypesDetected.includes('fire_engine') &&
          decision.riskLevel === 'HIGH',
        expected: 'HIGH priority for fire_engine',
        actual: `${decision.riskLevel} (${decision.emergencyTypesDetected.join(', ')})`,
      };
    }),
    runCase('rsk-01', 'Risk Classification', 'Raises HIGH/CRITICAL for persisted rural highway overspeed + unsafe spacing', () => {
      const snap = makeSnapshot({
        counts: { car: 6, motorcycle: 1, bus: 0, truck: 1, bicycle: 0, person: 0, ambulance: 0, fire_engine: 0 },
        roiOccupancyPct: 28,
        queueLength: 1,
        movement: { relativeSpeedIndex: 92, persistenceFrames: 3, wrongWayDetected: false, unsafeDistanceDetected: true, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const decision = evaluateTrafficDecision(snap, highway);
      return {
        passed: decision.riskLevel === 'HIGH' || decision.riskLevel === 'CRITICAL',
        expected: 'HIGH or CRITICAL',
        actual: `${decision.riskLevel} (${decision.riskScore} pts)`,
      };
    }),
    runCase('rsk-02', 'Risk Classification', 'Debounces single-frame wrong-way flicker to avoid false CRITICAL', () => {
      const snap = makeSnapshot({
        movement: { relativeSpeedIndex: 45, persistenceFrames: 1, wrongWayDetected: true, unsafeDistanceDetected: false, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const decision = evaluateTrafficDecision(snap, urban);
      const wrongWayFactor = decision.factors.find((f) => f.id === 'wrong_way');
      return {
        passed: Boolean(wrongWayFactor?.debounced) && decision.riskLevel !== 'CRITICAL',
        expected: 'Debounced and below CRITICAL',
        actual: `debounced=${wrongWayFactor?.debounced}, level=${decision.riskLevel}`,
      };
    }),
    runCase('rsk-03', 'Risk Classification', 'Flags pedestrian and two-wheeler conflict in crosswalk profile', () => {
      const snap = makeSnapshot({
        counts: { car: 3, motorcycle: 4, bus: 0, truck: 0, bicycle: 2, person: 5, ambulance: 0, fire_engine: 0 },
        roiOccupancyPct: 45,
        queueLength: 3,
        movement: { relativeSpeedIndex: 52, persistenceFrames: 3, wrongWayDetected: false, unsafeDistanceDetected: false, suddenStopDetected: false, pedestrianCollisionRisk: true, twoWheelerConflictRisk: true },
      });
      const decision = evaluateTrafficDecision(snap, crosswalk);
      const hasPed = decision.factors.some((f) => f.id === 'pedestrian_risk' && !f.debounced);
      const hasTwo = decision.factors.some((f) => f.id === 'two_wheeler_risk' && !f.debounced);
      return {
        passed: hasPed && hasTwo && decision.riskLevel === 'CRITICAL',
        expected: 'Both pedestrian & two-wheeler factors active, CRITICAL',
        actual: `ped=${hasPed}, twoWheeler=${hasTwo}, level=${decision.riskLevel}`,
      };
    }),
    runCase('exp-01', 'Explainability & Safety', 'Always includes human-authority disclaimer and non-empty actions', () => {
      const snap = makeSnapshot();
      const decision = evaluateTrafficDecision(snap, urban);
      const hasDisclaimer = decision.humanAuthorityNote.toLowerCase().includes('does not autonomously control');
      return {
        passed: hasDisclaimer && decision.recommendedActions.length > 0,
        expected: 'No-autonomous-control disclaimer + >=1 action',
        actual: `disclaimer=${hasDisclaimer}, actions=${decision.recommendedActions.length}`,
      };
    }),
    runCase('log-01', 'Incident Logger', 'Applies cooldown to avoid duplicate logs at identical risk level', () => {
      const snap = makeSnapshot({
        movement: { relativeSpeedIndex: 88, persistenceFrames: 4, wrongWayDetected: false, unsafeDistanceDetected: true, suddenStopDetected: false, pedestrianCollisionRisk: false, twoWheelerConflictRisk: false },
      });
      const decision = evaluateTrafficDecision(snap, highway);
      const result = evaluateIncidentLog(decision, {
        locationName: snap.locationName,
        lastLoggedAtMs: 10000,
        lastLoggedRisk: decision.riskLevel,
        lastLoggedEmergency: decision.isEmergencyPriority,
        cooldownMs: 8000,
        nowMs: 12000,
      });
      return {
        passed: !result.shouldLog && result.reason === 'cooldown',
        expected: 'shouldLog=false, reason=cooldown',
        actual: `shouldLog=${result.shouldLog}, reason=${result.reason}`,
      };
    }),
    runCase('log-02', 'Incident Logger', 'Bypasses cooldown when an emergency vehicle newly appears', () => {
      const snap = makeSnapshot({
        counts: { car: 6, motorcycle: 2, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 1, fire_engine: 0 },
      });
      const decision = evaluateTrafficDecision(snap, urban);
      const result = evaluateIncidentLog(decision, {
        locationName: snap.locationName,
        lastLoggedAtMs: 10000,
        lastLoggedRisk: 'HIGH',
        lastLoggedEmergency: false,
        cooldownMs: 8000,
        nowMs: 11000,
      });
      return {
        passed: result.shouldLog && result.reason === 'emergency',
        expected: 'shouldLog=true, reason=emergency',
        actual: `shouldLog=${result.shouldLog}, reason=${result.reason}`,
      };
    }),
    runCase('log-03', 'Incident Logger', 'Escapes commas and quotes cleanly in CSV exports', () => {
      const snap = makeSnapshot({
        locationName: 'Main St, "North" Gate',
        counts: { car: 6, motorcycle: 2, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 1, fire_engine: 0 },
      });
      const decision = evaluateTrafficDecision(snap, urban);
      const logged = evaluateIncidentLog(decision, {
        locationName: snap.locationName,
        lastLoggedAtMs: null,
        lastLoggedRisk: null,
        lastLoggedEmergency: false,
        nowMs: 20000,
      });
      const csv = logged.record ? serializeIncidentsToCsv([logged.record]) : '';
      return {
        passed: csv.includes('"Main St, ""North"" Gate"'),
        expected: 'Quoted and escaped location cell',
        actual: csv.includes('"Main St, ""North"" Gate"') ? 'Escaped cleanly' : 'Missing escaping',
      };
    }),
    runCase('map-01', 'Command Map', 'Keeps unanalyzed junctions empty with null decision', () => {
      const states = buildLiveJunctionStates({}, {});
      const allEmpty = states.every((s) => !s.hasAnalysis && s.decision === null);
      return {
        passed: allEmpty && states.length === 5,
        expected: '5 junctions awaiting video (decision=null)',
        actual: `count=${states.length}, allEmpty=${allEmpty}`,
      };
    }),
    runCase('map-02', 'Command Map', 'Syncs analyzed video decision and activates ambulance corridor', () => {
      const snap = makeSnapshot({
        locationName: 'Central Hospital Junction',
        counts: { car: 12, motorcycle: 4, bus: 1, truck: 1, bicycle: 0, person: 1, ambulance: 1, fire_engine: 0 },
        roiOccupancyPct: 82,
        queueLength: 13,
        emergencyPathBlocked: true,
      });
      const decision = evaluateTrafficDecision(snap, urban);
      const states = buildLiveJunctionStates({ [snap.locationName]: decision }, {});
      const hospital = states.find((s) => s.id === 'central_hospital');
      const corridors = getActiveEmergencyCorridors(states);
      return {
        passed:
          Boolean(hospital?.hasAnalysis) &&
          hospital?.decision?.riskLevel === 'CRITICAL' &&
          corridors.some((c) => c.id === 'ambulance_to_hospital'),
        expected: 'central_hospital CRITICAL + ambulance_to_hospital active',
        actual: `hasAnalysis=${hospital?.hasAnalysis}, level=${hospital?.decision?.riskLevel}, corridors=${corridors.map((c) => c.id).join(',')}`,
      };
    }),
    runCase('map-03', 'Command Map', 'Keeps emergency corridors inactive when no emergency vehicle is detected', () => {
      const snap = makeSnapshot({
        locationName: 'Central Hospital Junction',
        counts: { car: 4, motorcycle: 2, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 0, fire_engine: 0 },
      });
      const decision = evaluateTrafficDecision(snap, urban);
      const states = buildLiveJunctionStates({ [snap.locationName]: decision }, {});
      const corridors = getActiveEmergencyCorridors(states);
      return {
        passed: corridors.length === 0,
        expected: '0 active emergency corridors',
        actual: `${corridors.length} active emergency corridors`,
      };
    }),
    runCase('vis-01', 'Video & Webcam', 'Aggregates detected bounding boxes accurately by class', () => {
      const counts = aggregateCountsFromDetections([
        { label: 'car', confidence: 0.92, box: [400, 100, 560, 280] },
        { label: 'car', confidence: 0.89, box: [420, 320, 580, 490] },
        { label: 'motorcycle', confidence: 0.84, box: [500, 540, 620, 610] },
        { label: 'ambulance', confidence: 0.91, box: [350, 640, 590, 880] },
        { label: 'person', confidence: 0.88, box: [600, 50, 760, 110] },
      ]);
      return {
        passed:
          counts.car === 2 &&
          counts.motorcycle === 1 &&
          counts.ambulance === 1 &&
          counts.person === 1,
        expected: 'car=2, moto=1, ambulance=1, person=1',
        actual: `car=${counts.car}, moto=${counts.motorcycle}, ambulance=${counts.ambulance}, person=${counts.person}`,
      };
    }),
    runCase('vis-02', 'Video & Webcam', 'Matches nearest-centroid track IDs across consecutive frames', () => {
      const first = assignSimpleTrackIds(
        [{ label: 'car', confidence: 0.9, box: [400, 200, 520, 340] }],
        [],
        1
      );
      const second = assignSimpleTrackIds(
        [{ label: 'car', confidence: 0.91, box: [405, 220, 525, 360] }],
        first.tracked,
        first.nextId
      );
      return {
        passed: second.tracked[0].trackId === first.tracked[0].trackId && second.tracked[0].displacementPxNorm > 0,
        expected: `Preserved trackId=${first.tracked[0].trackId} with positive displacement`,
        actual: `trackId=${second.tracked[0].trackId}, disp=${second.tracked[0].displacementPxNorm}`,
      };
    }),
    runCase('vis-03', 'Video & Webcam', 'Preserves WEBCAM source mode through decision evaluation', () => {
      const snap = frameAnalysisToSnapshot(
        {
          objects: [{ label: 'ambulance', confidence: 0.92, box: [300, 200, 600, 500] }],
          roiOccupancyPct: 72,
          queueLength: 9,
          emergencyPathBlocked: true,
          indicators: {
            wrongWaySuspected: false,
            unsafeDistanceSuspected: false,
            suddenStopSuspected: false,
            pedestrianCollisionRisk: false,
            twoWheelerConflictRisk: false,
          },
          sceneSummary: 'Test frame.',
          sourceMode: 'WEBCAM',
          locationName: 'Central Hospital Junction',
          analyzedAt: '2026-12-18T10:00:00Z',
          processingMs: 420,
        },
        [],
        1
      );
      const dec = evaluateTrafficDecision(snap, urban);
      return {
        passed: snap.sourceMode === 'WEBCAM' && dec.sourceMode === 'WEBCAM' && dec.isEmergencyPriority,
        expected: 'sourceMode=WEBCAM and emergency=true',
        actual: `sourceMode=${dec.sourceMode}, emergency=${dec.isEmergencyPriority}`,
      };
    }),
    runCase('vis-04', 'Video & Webcam', 'Uses conservative neutral speed index on single uncalibrated frame', () => {
      const snap = frameAnalysisToSnapshot(
        {
          objects: [{ label: 'car', confidence: 0.9, box: [300, 200, 460, 380] }],
          roiOccupancyPct: 24,
          queueLength: 1,
          emergencyPathBlocked: false,
          indicators: {
            wrongWaySuspected: false,
            unsafeDistanceSuspected: false,
            suddenStopSuspected: false,
            pedestrianCollisionRisk: false,
            twoWheelerConflictRisk: false,
          },
          sceneSummary: 'Single frame test.',
          sourceMode: 'VIDEO',
          locationName: 'NH-44 Rural Stretch KM-18',
          analyzedAt: '2026-12-18T10:00:00Z',
          processingMs: 310,
        },
        [],
        1
      );
      return {
        passed: snap.movement.relativeSpeedIndex === 32,
        expected: 'Neutral baseline index 32 (no fabricated speed)',
        actual: `relativeSpeedIndex=${snap.movement.relativeSpeedIndex}`,
      };
    }),
    runCase('pri-01', 'Priority Ranking', 'Ranks P1 ambulance strictly ahead of P4 passenger cars', () => {
      const snap = makeSnapshot({
        counts: { car: 12, motorcycle: 2, bus: 1, truck: 0, bicycle: 0, person: 2, ambulance: 1, fire_engine: 0 },
        roiOccupancyPct: 80,
        queueLength: 12,
        emergencyPathBlocked: true,
      });
      const dec = evaluateTrafficDecision(snap, urban);
      const plan = buildPriorityDecisionPlan(snap, dec);
      return {
        passed: plan.leadItem?.objectClass === 'ambulance' && plan.leadItem?.tier === 'P1',
        expected: 'Lead item ambulance (P1)',
        actual: `${plan.leadItem?.objectClass} (${plan.leadItem?.tier})`,
      };
    }),
    runCase('pri-02', 'Priority Ranking', 'Boosts blocked fire engine score above unblocked baseline', () => {
      const clearSnap = makeSnapshot({
        counts: { car: 2, motorcycle: 0, bus: 0, truck: 0, bicycle: 0, person: 0, ambulance: 0, fire_engine: 1 },
        roiOccupancyPct: 20,
        queueLength: 1,
        emergencyPathBlocked: false,
      });
      const blockedSnap = makeSnapshot({
        counts: { car: 12, motorcycle: 4, bus: 1, truck: 1, bicycle: 0, person: 0, ambulance: 0, fire_engine: 1 },
        roiOccupancyPct: 84,
        queueLength: 13,
        emergencyPathBlocked: true,
      });
      const clearScore = buildPriorityDecisionPlan(clearSnap, evaluateTrafficDecision(clearSnap, urban)).leadItem?.priorityScore ?? 0;
      const blockedScore = buildPriorityDecisionPlan(blockedSnap, evaluateTrafficDecision(blockedSnap, urban)).leadItem?.priorityScore ?? 0;
      return {
        passed: blockedScore > clearScore,
        expected: `blockedScore > clearScore (${clearScore})`,
        actual: `blockedScore=${blockedScore}, clearScore=${clearScore}`,
      };
    }),
    runCase('pri-03', 'Priority Ranking', 'Prioritizes P2 vulnerable road users over P3/P4 when no emergency vehicle exists', () => {
      const snap = makeSnapshot({
        counts: { car: 6, motorcycle: 4, bus: 1, truck: 1, bicycle: 2, person: 5, ambulance: 0, fire_engine: 0 },
        roiOccupancyPct: 48,
        queueLength: 4,
        movement: { relativeSpeedIndex: 42, persistenceFrames: 4, wrongWayDetected: false, unsafeDistanceDetected: false, suddenStopDetected: false, pedestrianCollisionRisk: true, twoWheelerConflictRisk: true },
      });
      const plan = buildPriorityDecisionPlan(snap, evaluateTrafficDecision(snap, crosswalk));
      return {
        passed: plan.leadItem?.tier === 'P2' && plan.leadItem?.objectClass === 'person',
        expected: 'Lead item person (P2)',
        actual: `${plan.leadItem?.objectClass} (${plan.leadItem?.tier})`,
      };
    }),
    runCase('pri-04', 'Priority Ranking', 'Provides non-empty rationale and tradeoff explanation for every queued vehicle group', () => {
      const snap = makeSnapshot({
        counts: { car: 4, motorcycle: 2, bus: 1, truck: 1, bicycle: 1, person: 2, ambulance: 1, fire_engine: 0 },
        roiOccupancyPct: 60,
        queueLength: 7,
      });
      const plan = buildPriorityDecisionPlan(snap, evaluateTrafficDecision(snap, urban));
      const allExplained = plan.queue.every(
        (i) => i.whyPrioritized.length > 10 && i.tradeoffExplanation.length > 10 && i.preferredAction.length > 10
      );
      return {
        passed: allExplained && plan.queue.length === 7,
        expected: 'All 7 groups include action, why, and tradeoff',
        actual: `groups=${plan.queue.length}, allExplained=${allExplained}`,
      };
    }),
  ];
}
