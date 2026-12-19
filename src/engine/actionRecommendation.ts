import { SYSTEM_DISCLAIMERS } from '../config/trafficConfig';
import {
  CameraConfig,
  DecisionResult,
  TrafficSnapshot,
} from '../types/traffic';
import { analyzeTrafficDensity } from './trafficAnalysis';
import { RiskEvaluator, ruleBasedRiskEvaluator } from './riskAssessment';

/**
 * Generates clear, human-readable alerts and traffic police recommendations.
 * Final authority remains with authorized traffic personnel; no autonomous signal control.
 */
export function evaluateTrafficDecision(
  snapshot: TrafficSnapshot,
  config: CameraConfig,
  evaluator: RiskEvaluator = ruleBasedRiskEvaluator
): DecisionResult {
  const density = analyzeTrafficDensity(snapshot, config);
  const assessment = evaluator.evaluate(snapshot, density, config);

  const recommendedActions: string[] = [];
  const activeFactorIds = new Set(
    assessment.factors.filter((f) => !f.debounced).map((f) => f.id)
  );

  let alertMessage = 'Traffic conditions are nominal. Continue routine monitoring.';

  if (assessment.isEmergencyPriority) {
    const vehicleNames = assessment.emergencyTypesDetected
      .map((t) => (t === 'ambulance' ? 'Ambulance' : 'Fire Engine'))
      .join(' & ');
    const blocked =
      snapshot.emergencyPathBlocked ||
      density.level === 'Heavy' ||
      density.level === 'Severe';

    alertMessage = blocked
      ? `PRIORITY ALERT: ${vehicleNames} detected in ${density.level.toLowerCase()} congestion — clearance support recommended.`
      : `PRIORITY NOTICE: ${vehicleNames} approaching ${snapshot.locationName} — prepare clear corridor.`;

    recommendedActions.push(
      `Notify on-duty traffic police near ${snapshot.locationName} to manually prioritize the ${vehicleNames.toLowerCase()} lane.`
    );
    if (blocked) {
      recommendedActions.push(
        'Request manual diversion of turning/queued vehicles away from the emergency approach lane.'
      );
      recommendedActions.push(
        'Alert the next downstream junction team to prepare a clear receiving corridor before arrival.'
      );
    } else {
      recommendedActions.push(
        'Monitor upstream and downstream density until the emergency vehicle clears the junction.'
      );
    }
  } else if (assessment.riskLevel === 'CRITICAL') {
    alertMessage = `CRITICAL RISK: Multiple or high-severity road-safety indicators observed at ${snapshot.locationName}.`;
  } else if (assessment.riskLevel === 'HIGH') {
    alertMessage = `HIGH RISK: Elevated accident-risk indicators detected at ${snapshot.locationName}.`;
  } else if (assessment.riskLevel === 'MEDIUM') {
    alertMessage = `MEDIUM RISK: Early caution indicators detected at ${snapshot.locationName}.`;
  }

  if (activeFactorIds.has('wrong_way')) {
    recommendedActions.push(
      'Alert nearest patrol officer to intercept or guide the wrong-way vehicle safely off the active lane.'
    );
  }
  if (activeFactorIds.has('pedestrian_risk')) {
    recommendedActions.push(
      'Deploy manual crossing assistance or activate pedestrian warning signage if available.'
    );
  }
  if (activeFactorIds.has('two_wheeler_risk')) {
    recommendedActions.push(
      'Flag corridor for two-wheeler rider safety caution and check for obstructed shoulder/service lanes.'
    );
  }
  if (activeFactorIds.has('overspeed_indicator')) {
    recommendedActions.push(
      'Treat relative speed as an indicator only; direct field personnel to verify with calibrated speed equipment.'
    );
  }
  if (activeFactorIds.has('sudden_stop')) {
    recommendedActions.push(
      'Verify whether a stalled vehicle, minor crash, or road obstacle is blocking the active lane.'
    );
  }
  if (activeFactorIds.has('unsafe_distance')) {
    recommendedActions.push(
      'Issue caution advisory where signage exists to reduce tailgating in the monitored stretch.'
    );
  }

  if (density.level === 'Severe' && !assessment.isEmergencyPriority) {
    recommendedActions.push(
      'Consider manual phase extension on the congested approach or temporary traffic diversion.'
    );
  } else if (density.level === 'Heavy' && recommendedActions.length === 0) {
    recommendedActions.push(
      'Monitor queue growth closely and prepare manual diversion if occupancy crosses the severe threshold.'
    );
  }

  if (recommendedActions.length === 0) {
    const hasDebounced = assessment.factors.some((f) => f.debounced);
    recommendedActions.push(
      hasDebounced
        ? 'Transient indicator below frame persistence threshold; continue monitoring to verify before acting.'
        : 'No immediate police intervention needed. Maintain standard camera observation.'
    );
  }

  const topFactors = assessment.factors.slice(0, 3);
  const explanationSummary =
    topFactors.length > 0
      ? topFactors.map((f) => f.title).join(' · ')
      : `Density is ${density.level} (${density.compositeScore}/100) with no active risk indicators.`;

  return {
    snapshotId: snapshot.id,
    timestamp: snapshot.timestamp,
    sourceMode: snapshot.sourceMode,
    isSimulated: snapshot.sourceMode === 'SIMULATED',
    density,
    riskLevel: assessment.riskLevel,
    riskScore: assessment.riskScore,
    isEmergencyPriority: assessment.isEmergencyPriority,
    emergencyTypesDetected: assessment.emergencyTypesDetected,
    alertMessage,
    explanationSummary,
    factors: assessment.factors,
    recommendedActions,
    limitationsNote: assessment.isEmergencyPriority
      ? `${SYSTEM_DISCLAIMERS.emergencyDetection} ${SYSTEM_DISCLAIMERS.uncalibratedCamera}`
      : SYSTEM_DISCLAIMERS.uncalibratedCamera,
    humanAuthorityNote: SYSTEM_DISCLAIMERS.humanAuthority,
  };
}
