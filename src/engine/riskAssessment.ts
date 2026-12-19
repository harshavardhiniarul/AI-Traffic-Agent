import {
  CameraConfig,
  DensityBreakdown,
  EmergencyVehicleType,
  RiskFactor,
  RiskLevel,
  TrafficSnapshot,
} from '../types/traffic';

export interface RiskAssessmentOutput {
  riskLevel: RiskLevel;
  riskScore: number;
  isEmergencyPriority: boolean;
  emergencyTypesDetected: EmergencyVehicleType[];
  factors: RiskFactor[];
}

/**
 * Modular evaluator interface so a future ML-based risk predictor
 * can plug into the exact same pipeline as the rule-based engine.
 */
export interface RiskEvaluator {
  id: string;
  evaluate(
    snapshot: TrafficSnapshot,
    density: DensityBreakdown,
    config: CameraConfig
  ): RiskAssessmentOutput;
}

function mapScoreToRiskLevel(score: number): RiskLevel {
  if (score >= 70) return 'CRITICAL';
  if (score >= 45) return 'HIGH';
  if (score >= 22) return 'MEDIUM';
  return 'LOW';
}

function isPersisted(frames: number, minFrames: number): boolean {
  return frames >= Math.max(1, minFrames);
}

export const ruleBasedRiskEvaluator: RiskEvaluator = {
  id: 'rule_based_v1',
  evaluate(
    snapshot: TrafficSnapshot,
    density: DensityBreakdown,
    config: CameraConfig
  ): RiskAssessmentOutput {
    const factors: RiskFactor[] = [];
    const emergencyTypesDetected: EmergencyVehicleType[] = [];

    if (snapshot.counts.ambulance > 0) emergencyTypesDetected.push('ambulance');
    if (snapshot.counts.fire_engine > 0) emergencyTypesDetected.push('fire_engine');

    const isEmergencyPriority = emergencyTypesDetected.length > 0;
    const minFrames = config.minPersistenceFrames;
    const frames = Math.max(0, snapshot.movement.persistenceFrames);
    const persisted = isPersisted(frames, minFrames);

    // 1. PRIMARY THEME: Emergency Vehicle Priority & Blocked Corridor
    if (isEmergencyPriority) {
      const label = emergencyTypesDetected
        .map((t) => (t === 'ambulance' ? 'ambulance' : 'fire engine'))
        .join(' and ');
      const congested = density.level === 'Heavy' || density.level === 'Severe';
      const blocked = snapshot.emergencyPathBlocked || congested;
      const sourceNote =
        snapshot.sourceMode === 'SIMULATED'
          ? 'Source is tagged as SIMULATED emergency input.'
          : 'Detected from configured emergency-vehicle pipeline.';

      factors.push({
        id: 'emergency_presence',
        category: 'emergency',
        title: blocked
          ? 'Emergency vehicle blocked by traffic congestion'
          : 'Emergency vehicle approaching active road',
        severity: blocked ? 'CRITICAL' : 'HIGH',
        points: blocked ? 72 : 48,
        observed: `${label} present · Density: ${density.level} · Path blocked: ${snapshot.emergencyPathBlocked ? 'Yes' : 'No'}`,
        explanation: blocked
          ? `An active ${label} is present during ${density.level.toLowerCase()} traffic, creating immediate response delay risk. ${sourceNote}`
          : `An active ${label} is entering the monitored corridor and requires proactive clearance monitoring. ${sourceNote}`,
        debounced: false,
      });
    }

    // 2. Wrong-way driving
    if (snapshot.movement.wrongWayDetected) {
      factors.push({
        id: 'wrong_way',
        category: 'trajectory',
        title: 'Wrong-way vehicle trajectory indicator',
        severity: persisted ? 'CRITICAL' : 'MEDIUM',
        points: persisted ? 58 : 16,
        observed: `Opposing track direction · ${frames}/${minFrames} frames`,
        explanation: persisted
          ? 'Tracked vehicle moved opposite to the configured lane direction across consecutive frames, creating head-on collision risk.'
          : 'Possible wrong-way vector seen briefly; held at reduced severity until persistence threshold is met to prevent false alarms.',
        debounced: !persisted,
      });
    }

    // 3. SUPPORTING THEME: Safer Speeds on Rural Roads & Highways
    if (snapshot.movement.relativeSpeedIndex > config.overspeedThreshold) {
      const delta = snapshot.movement.relativeSpeedIndex - config.overspeedThreshold;
      const severeSpeed = delta >= 18;
      factors.push({
        id: 'overspeed_indicator',
        category: 'speed',
        title: 'Elevated relative speed indicator',
        severity: persisted ? (severeSpeed ? 'HIGH' : 'MEDIUM') : 'LOW',
        points: persisted ? (severeSpeed ? 36 : 24) : 10,
        observed: `Relative speed index ${snapshot.movement.relativeSpeedIndex}/100 (limit ${config.overspeedThreshold}) · ${frames}/${minFrames} frames`,
        explanation: config.cameraCalibrated
          ? 'Measured speed indicator exceeds the configured limit for this calibrated camera zone.'
          : 'Relative pixel-plane speed exceeds the configured threshold (uncalibrated camera; verify real speed on site).',
        debounced: !persisted,
      });
    }

    // 4. SUPPORTING THEME: Pedestrian Collision Risk
    if (snapshot.movement.pedestrianCollisionRisk && snapshot.counts.person > 0) {
      const highSpeed = snapshot.movement.relativeSpeedIndex >= config.overspeedThreshold * 0.8;
      factors.push({
        id: 'pedestrian_risk',
        category: 'vulnerable_user',
        title: 'Pedestrian-vehicle path conflict risk',
        severity: persisted ? (highSpeed ? 'CRITICAL' : 'HIGH') : 'MEDIUM',
        points: persisted ? (highSpeed ? 52 : 38) : 14,
        observed: `${snapshot.counts.person} person(s) near active lane · Relative speed ${snapshot.movement.relativeSpeedIndex}/100`,
        explanation: persisted
          ? 'Observed pedestrian trajectory overlaps or closely approaches active vehicle paths, elevating collision risk.'
          : 'Brief pedestrian proximity detected; waiting for persistence confirmation.',
        debounced: !persisted,
      });
    }

    // 5. SUPPORTING THEME: Two-Wheeler Rider Conflict Risk
    const twoWheelerCount = snapshot.counts.motorcycle + snapshot.counts.bicycle;
    if (snapshot.movement.twoWheelerConflictRisk && twoWheelerCount > 0) {
      factors.push({
        id: 'two_wheeler_risk',
        category: 'vulnerable_user',
        title: 'Two-wheeler lateral conflict risk',
        severity: persisted ? 'HIGH' : 'MEDIUM',
        points: persisted ? 32 : 12,
        observed: `${twoWheelerCount} two-wheeler(s) in conflict zone · ${frames}/${minFrames} frames`,
        explanation: persisted
          ? 'Motorcycle or bicycle tracks are closing rapidly with larger vehicles, increasing side-swipe or braking crash risk.'
          : 'Transient two-wheeler proximity indicator below frame debounce limit.',
        debounced: !persisted,
      });
    }

    // 6. Unsafe following distance
    if (snapshot.movement.unsafeDistanceDetected && density.totalVehicles >= 2) {
      factors.push({
        id: 'unsafe_distance',
        category: 'proximity',
        title: 'Unsafe vehicle spacing indicator',
        severity: persisted ? 'MEDIUM' : 'LOW',
        points: persisted ? 22 : 8,
        observed: `Close spacing across ${density.totalVehicles} vehicles · ${frames}/${minFrames} frames`,
        explanation: persisted
          ? 'Observed gap between successive vehicle bounding boxes is tighter than the configured relative safe gap.'
          : 'Short spacing observed below persistence threshold; monitoring for confirmation.',
        debounced: !persisted,
      });
    }

    // 7. Sudden stopping / lane stall
    if (snapshot.movement.suddenStopDetected && density.totalVehicles >= 1) {
      const stalledInTraffic = density.level === 'Heavy' || density.level === 'Severe';
      factors.push({
        id: 'sudden_stop',
        category: 'trajectory',
        title: 'Sudden stopping or lane obstruction indicator',
        severity: persisted ? (stalledInTraffic ? 'HIGH' : 'MEDIUM') : 'LOW',
        points: persisted ? (stalledInTraffic ? 30 : 20) : 8,
        observed: `Abrupt deceleration · Density: ${density.level} · ${frames}/${minFrames} frames`,
        explanation: persisted
          ? 'One or more vehicles decelerated abruptly in an active lane, raising rear-end collision and bottleneck risk.'
          : 'Brief deceleration event awaiting frame confirmation.',
        debounced: !persisted,
      });
    }

    // 8. Traffic congestion factor (always contributes when Heavy/Severe)
    if (density.level === 'Severe') {
      factors.push({
        id: 'congestion_severe',
        category: 'congestion',
        title: 'Severe road congestion',
        severity: 'MEDIUM',
        points: 22,
        observed: `Density score ${density.compositeScore}/100 · Occupancy ${snapshot.roiOccupancyPct}% · Queue ${snapshot.queueLength}`,
        explanation: 'Road-region occupancy and queue length indicate severe congestion that slows emergency response and raises stop-and-go conflict risk.',
        debounced: false,
      });
    } else if (density.level === 'Heavy') {
      factors.push({
        id: 'congestion_heavy',
        category: 'congestion',
        title: 'Heavy traffic volume',
        severity: 'LOW',
        points: 12,
        observed: `Density score ${density.compositeScore}/100 · Occupancy ${snapshot.roiOccupancyPct}% · Queue ${snapshot.queueLength}`,
        explanation: 'Traffic is moving slowly with building queues; monitor for spillover into adjacent junctions.',
        debounced: false,
      });
    }

    // Sum capped at 100, and sort highest contribution first for explainability.
    const rawScore = factors.reduce((acc, f) => acc + f.points, 0);
    const riskScore = Math.min(100, rawScore);
    const riskLevel = mapScoreToRiskLevel(riskScore);

    factors.sort((a, b) => b.points - a.points);

    return {
      riskLevel,
      riskScore,
      isEmergencyPriority,
      emergencyTypesDetected,
      factors,
    };
  },
};
