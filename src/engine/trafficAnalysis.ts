import { OBJECT_CLASS_CATALOG } from '../config/trafficConfig';
import {
  CameraConfig,
  DensityBreakdown,
  DensityLevel,
  TrafficSnapshot,
  VehicleCounts,
} from '../types/traffic';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function countTotalVehicles(counts: VehicleCounts): number {
  return (
    Math.max(0, counts.car) +
    Math.max(0, counts.motorcycle) +
    Math.max(0, counts.bus) +
    Math.max(0, counts.truck) +
    Math.max(0, counts.bicycle) +
    Math.max(0, counts.ambulance) +
    Math.max(0, counts.fire_engine)
  );
}

export function countVulnerableUsers(counts: VehicleCounts): number {
  return (
    Math.max(0, counts.person) +
    Math.max(0, counts.motorcycle) +
    Math.max(0, counts.bicycle)
  );
}

export function computeWeightedVehicleUnits(counts: VehicleCounts): number {
  let total = 0;
  for (const meta of OBJECT_CLASS_CATALOG) {
    if (meta.weight > 0) {
      total += Math.max(0, counts[meta.key]) * meta.weight;
    }
  }
  return Number(total.toFixed(1));
}

/**
 * Classifies traffic density using four combined factors rather than raw count alone:
 * 1. Capacity-normalized vehicle count (weighted by vehicle size)
 * 2. Road-region-of-interest (ROI) occupancy percentage
 * 3. Vehicle queue length behind stop line
 * 4. Slowdown factor (only when vehicles are actually present)
 */
export function analyzeTrafficDensity(
  snapshot: TrafficSnapshot,
  config: CameraConfig
): DensityBreakdown {
  const totalVehicles = countTotalVehicles(snapshot.counts);
  const weightedVehicleUnits = computeWeightedVehicleUnits(snapshot.counts);
  const vulnerableUserCount = countVulnerableUsers(snapshot.counts);

  const safeCapacity = Math.max(1, config.roiVehicleCapacity);
  const safeQueueMax = Math.max(1, config.severeQueueLength);

  const countComponent = clamp((weightedVehicleUnits / safeCapacity) * 100, 0, 100);
  const occupancyComponent = clamp(snapshot.roiOccupancyPct, 0, 100);
  const queueComponent = clamp((Math.max(0, snapshot.queueLength) / safeQueueMax) * 100, 0, 100);

  // An empty road moving slowly shouldn't read as congestion; require vehicles present.
  const hasTraffic = totalVehicles >= 2 || snapshot.roiOccupancyPct >= 10;
  const speedRatio = clamp(snapshot.movement.relativeSpeedIndex / 55, 0, 1);
  const slowdownComponent = hasTraffic ? clamp((1 - speedRatio) * 100, 0, 100) : 0;

  const w = config.densityWeights;
  const weightSum = Math.max(
    0.001,
    w.vehicleCount + w.roiOccupancy + w.queueLength + w.slowdownFactor
  );

  const compositeScore = Number(
    (
      (countComponent * w.vehicleCount +
        occupancyComponent * w.roiOccupancy +
        queueComponent * w.queueLength +
        slowdownComponent * w.slowdownFactor) /
      weightSum
    ).toFixed(1)
  );

  const t = config.densityThresholds;
  let level: DensityLevel = 'Low';
  let congestionStatus = 'Free-flowing traffic';
  let roadConditionStatus = 'Clear corridor';

  if (compositeScore >= t.severe) {
    level = 'Severe';
    congestionStatus = 'Gridlock / severe bottleneck';
    roadConditionStatus = 'Heavily obstructed';
  } else if (compositeScore >= t.heavy) {
    level = 'Heavy';
    congestionStatus = 'Heavy congestion and slow queue';
    roadConditionStatus = 'Restricted lane movement';
  } else if (compositeScore >= t.moderate) {
    level = 'Moderate';
    congestionStatus = 'Building volume, steady movement';
    roadConditionStatus = 'Passable with caution';
  }

  return {
    level,
    compositeScore,
    totalVehicles,
    weightedVehicleUnits,
    vulnerableUserCount,
    countComponent: Number(countComponent.toFixed(1)),
    occupancyComponent: Number(occupancyComponent.toFixed(1)),
    queueComponent: Number(queueComponent.toFixed(1)),
    slowdownComponent: Number(slowdownComponent.toFixed(1)),
    congestionStatus,
    roadConditionStatus,
  };
}
