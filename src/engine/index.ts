export {
  analyzeTrafficDensity,
  computeWeightedVehicleUnits,
  countTotalVehicles,
  countVulnerableUsers,
} from './trafficAnalysis';
export { ruleBasedRiskEvaluator } from './riskAssessment';
export type { RiskAssessmentOutput, RiskEvaluator } from './riskAssessment';
export { evaluateTrafficDecision } from './actionRecommendation';
export { buildPriorityDecisionPlan } from './vehiclePriority';
