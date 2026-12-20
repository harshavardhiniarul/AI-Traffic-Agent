import {
  DecisionResult,
  ObjectClassKey,
  PriorityDecisionPlan,
  PriorityTier,
  TrafficSnapshot,
  VehiclePriorityItem,
} from '../types/traffic';

const TIER_LABELS: Record<PriorityTier, string> = {
  P1: 'Critical Emergency',
  P2: 'Vulnerable Road User',
  P3: 'Heavy / High-Impact Vehicle',
  P4: 'Standard Passenger Flow',
};

const CLASS_LABELS: Record<ObjectClassKey, string> = {
  ambulance: 'Ambulance',
  fire_engine: 'Fire Engine',
  person: 'Pedestrians',
  motorcycle: 'Motorcycles',
  bicycle: 'Bicycles',
  bus: 'Public Bus',
  truck: 'Cargo Truck',
  car: 'Passenger Cars',
};

function getTierForClass(key: ObjectClassKey): PriorityTier {
  if (key === 'ambulance' || key === 'fire_engine') return 'P1';
  if (key === 'person' || key === 'motorcycle' || key === 'bicycle') return 'P2';
  if (key === 'bus' || key === 'truck') return 'P3';
  return 'P4';
}

function getBaseScore(key: ObjectClassKey): number {
  switch (key) {
    case 'ambulance':
      return 92;
    case 'fire_engine':
      return 90;
    case 'person':
      return 64;
    case 'bicycle':
      return 56;
    case 'motorcycle':
      return 54;
    case 'bus':
      return 42;
    case 'truck':
      return 38;
    case 'car':
      return 22;
  }
}

/**
 * Ranks every present vehicle/road-user class using a transparent 4-tier
 * life-safety priority hierarchy and explains BOTH why it is prioritized and
 * how lower-priority traffic should yield or divert.
 */
export function buildPriorityDecisionPlan(
  snapshot: TrafficSnapshot,
  decision: DecisionResult
): PriorityDecisionPlan {
  const congested =
    decision.density.level === 'Heavy' || decision.density.level === 'Severe';
  const items: Omit<VehiclePriorityItem, 'rank'>[] = [];

  (Object.keys(snapshot.counts) as ObjectClassKey[]).forEach((key) => {
    const count = snapshot.counts[key];
    if (count <= 0) return;

    const tier = getTierForClass(key);
    let score = getBaseScore(key);
    let preferredAction = '';
    let whyPrioritized = '';
    let tradeoffExplanation = '';

    if (key === 'ambulance') {
      const blocked = snapshot.emergencyPathBlocked || congested;
      if (blocked) score = Math.min(100, score + 8);
      preferredAction = blocked
        ? `Manually clear the ${snapshot.locationName} inner lane immediately and hold cross-traffic so the ambulance reaches the hospital corridor without stopping.`
        : `Prepare a clear green corridor ahead of the ambulance and alert the next downstream junction team.`;
      whyPrioritized = blocked
        ? `Critical medical emergency (P1) currently delayed by ${decision.density.level.toLowerCase()} traffic (occupancy ${snapshot.roiOccupancyPct}%). Every minute saved directly improves crash-victim survival outcomes.`
        : `Active medical emergency vehicle (P1) always takes top precedence over civilian traffic to prevent delay.`;
      tradeoffExplanation =
        'Lower-priority P4 passenger cars, P3 trucks/buses, and non-crossing traffic are held briefly or diverted to the adjacent lane until the ambulance clears.';
    } else if (key === 'fire_engine') {
      const blocked = snapshot.emergencyPathBlocked || congested;
      if (blocked) score = Math.min(100, score + 8);
      preferredAction = blocked
        ? `Direct queued vehicles onto the outer shoulder to open a wide clearance path for the fire engine and notify downstream personnel.`
        : `Keep the approach lane clear of stopping or turning vehicles until the fire engine clears the junction.`;
      whyPrioritized = blocked
        ? `Life-safety fire/rescue vehicle (P1) requires wider lane clearance and is obstructed by ${decision.density.level.toLowerCase()} congestion.`
        : `Fire and rescue dispatch (P1) receives immediate precedence over routine civilian flow.`;
      tradeoffExplanation =
        'P4 cars and P3 heavy vehicles in adjacent turning lanes yield right-of-way so the wider fire engine chassis can pass safely.';
    } else if (key === 'person') {
      const atRisk = snapshot.movement.pedestrianCollisionRisk;
      if (atRisk) score = Math.min(84, score + 16);
      preferredAction = atRisk
        ? 'Pause approaching vehicle movement manually and guide pedestrians safely across the zebra crossing before releasing traffic.'
        : 'Monitor the crosswalk edge and keep stop lines clear so pedestrians stay visible to turning drivers.';
      whyPrioritized = atRisk
        ? `Pedestrians (P2) have zero physical crash protection and are currently inside or approaching an active vehicle conflict zone (${count} observed).`
        : 'Pedestrians (P2) are the most vulnerable road users in mixed traffic and outrank passenger cars whenever crossing conflicts arise.';
      tradeoffExplanation = decision.isEmergencyPriority
        ? 'Keep pedestrians safely held on the sidewalk until the P1 emergency vehicle passes, then provide immediate crossing clearance.'
        : 'Standard P4 cars and turning vehicles pause behind the stop line to allow safe pedestrian crossing.';
    } else if (key === 'motorcycle' || key === 'bicycle') {
      const atRisk = snapshot.movement.twoWheelerConflictRisk;
      if (atRisk) score = Math.min(80, score + 14);
      const labelLower = key === 'motorcycle' ? 'motorcycles' : 'bicycles';
      preferredAction = atRisk
        ? `Signal larger vehicles to widen lateral spacing and reduce approach speed near the ${labelLower} lane.`
        : `Keep the outer lane unobstructed so ${labelLower} do not weave between heavy vehicles and cars.`;
      whyPrioritized = atRisk
        ? `${CLASS_LABELS[key]} (P2) lack cabin protection and show elevated side-swipe/braking conflict risk with larger traffic (${count} observed).`
        : `Two-wheelers (P2) carry higher rider injury risk than enclosed cars, especially near junctions and heavy trucks.`;
      tradeoffExplanation = decision.isEmergencyPriority
        ? 'Guide two-wheelers calmly toward the curb lane so P1 emergency response retains the center lane safely.'
        : 'Discourage P3 heavy vehicles and P4 cars from overtaking closely in narrow segments.';
    } else if (key === 'bus') {
      if (congested) score += 6;
      preferredAction =
        'Prevent unnecessary lane changes by keeping the bus steady in its lane; clear turning conflicts ahead to protect passenger braking distance.';
      whyPrioritized = `Public transit bus (P3) carries high passenger occupancy and occupies ${count > 1 ? 'substantial' : 'significant'} junction space (2.5 PCU weight each), strongly affecting queue clearance.`;
      tradeoffExplanation = decision.isEmergencyPriority
        ? 'Hold the bus stationary in the curb lane if space permits so the P1 emergency vehicle bypasses cleanly.'
        : 'Priority slightly above solo P4 passenger cars when clearing heavy queues to move more commuters per cycle.';
    } else if (key === 'truck') {
      if (snapshot.movement.suddenStopDetected || snapshot.movement.relativeSpeedIndex > 65) {
        score += 10;
      }
      preferredAction =
        'Maintain clear stop-line visibility ahead of cargo trucks and avoid abrupt hand-stop signals at close range due to longer stopping distance.';
      whyPrioritized = `Heavy cargo truck (P3) has high momentum and extended braking distance (${count} present), amplifying rear-end and side-impact crash severity.`;
      tradeoffExplanation =
        'Yields immediately to P1 emergency vehicles and P2 crossing conflicts, while taking clearance caution over P4 cars during sudden-stop waves.';
    } else {
      // Standard passenger cars (P4)
      if (snapshot.movement.wrongWayDetected) {
        score = 86;
        preferredAction =
          'Alert field personnel to safely intercept and redirect the wrong-way vehicle out of opposing lanes.';
        whyPrioritized =
          'Normally P4 standard flow, elevated here solely because a wrong-way trajectory poses immediate head-on collision risk.';
        tradeoffExplanation =
          'All nearby approaches should slow down under officer supervision until the wrong-way hazard is cleared.';
      } else {
        preferredAction = decision.isEmergencyPriority
          ? 'Instruct drivers in the emergency lane to pull slightly left/right and hold cross-approach cars behind the stop line.'
          : congested
          ? 'Meter incoming flow or suggest alternate bypass route (Civic Avenue East) to trim queue length.'
          : 'Maintain normal signal cadence and routine camera monitoring.';
        whyPrioritized =
          'Enclosed passenger cars (P4) carry lower individual vulnerability than pedestrians/two-wheelers and no life-safety emergency override.';
        tradeoffExplanation =
          'Passenger cars wait or divert first whenever P1 emergency vehicles, P2 pedestrian/two-wheeler safety, or P3 transit clearance need space.';
      }
    }

    items.push({
      id: `prio-${key}`,
      objectClass: key,
      label: CLASS_LABELS[key],
      count,
      tier,
      tierLabel: TIER_LABELS[tier],
      priorityScore: score,
      preferredAction,
      whyPrioritized,
      tradeoffExplanation,
    });
  });

  // Sort strictly by highest priorityScore, then tier order (P1 before P2 before P3 before P4)
  const tierRank: Record<PriorityTier, number> = { P1: 0, P2: 1, P3: 2, P4: 3 };
  items.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    return tierRank[a.tier] - tierRank[b.tier];
  });

  const queue: VehiclePriorityItem[] = items.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  const leadItem = queue[0] ?? null;

  let primaryDirective = 'No vehicles currently detected in this camera view.';
  let overallRationale =
    'Continue routine monitoring until traffic enters the monitored road region.';

  if (leadItem) {
    if (leadItem.tier === 'P1') {
      primaryDirective = `Prioritize ${leadItem.label} (${leadItem.tier}) first at ${snapshot.locationName}.`;
      overallRationale = `Emergency life-safety override active: ${leadItem.label.toLowerCase()} outranks ${
        queue.length - 1
      } other road-user group(s) so crash victims and rescue teams are not delayed by ${decision.density.level.toLowerCase()} traffic.`;
    } else if (leadItem.tier === 'P2') {
      primaryDirective = `Protect ${leadItem.label} (${leadItem.tier}) first at ${snapshot.locationName}.`;
      overallRationale = `No emergency vehicle is present, so vulnerable road users with higher injury exposure take precedence over heavy vehicles (P3) and standard passenger cars (P4).`;
    } else if (leadItem.tier === 'P3') {
      primaryDirective = `Manage ${leadItem.label} (${leadItem.tier}) movement first at ${snapshot.locationName}.`;
      overallRationale = `Heavy vehicles govern braking risk and junction occupancy right now, taking clearance focus over solo P4 passenger cars.`;
    } else {
      primaryDirective =
        snapshot.movement.wrongWayDetected
          ? `Address wrong-way hazard involving ${leadItem.label} immediately.`
          : `Routine flow management for ${leadItem.label} (${leadItem.tier}).`;
      overallRationale =
        snapshot.movement.wrongWayDetected
          ? 'Although passenger cars are normally P4, wrong-way movement creates an acute head-on collision risk requiring officer attention.'
          : 'No emergency vehicles, vulnerable-user conflicts, or heavy-vehicle bottlenecks detected; maintain standard traffic flow.';
    }
  }

  const officerChecklist = queue.slice(0, 3).map((item) => item.preferredAction);
  if (officerChecklist.length === 0) {
    officerChecklist.push('Maintain standard observation; no manual intervention needed.');
  }

  return {
    leadItem,
    queue,
    primaryDirective,
    overallRationale,
    officerChecklist,
  };
}
