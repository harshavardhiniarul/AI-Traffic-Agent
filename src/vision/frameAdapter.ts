import {
  DetectedObjectBox,
  FrameAnalysisResponse,
  TrackedObjectBox,
  TrafficSnapshot,
  VehicleCounts,
} from '../types/traffic';

const ZERO_COUNTS: VehicleCounts = {
  car: 0,
  motorcycle: 0,
  bus: 0,
  truck: 0,
  bicycle: 0,
  person: 0,
  ambulance: 0,
  fire_engine: 0,
};

/**
 * Counts detected objects into our shared VehicleCounts structure.
 */
export function aggregateCountsFromDetections(
  objects: DetectedObjectBox[]
): VehicleCounts {
  const counts: VehicleCounts = { ...ZERO_COUNTS };
  for (const obj of objects) {
    if (obj.label in counts) {
      counts[obj.label] += 1;
    }
  }
  return counts;
}

/**
 * Lightweight nearest-centroid tracker across consecutive analyzed frames.
 * Preserves track IDs for objects of the same class within a normalized distance limit.
 */
export function assignSimpleTrackIds(
  detections: DetectedObjectBox[],
  previousTracks: TrackedObjectBox[],
  nextIdStart = 1,
  maxDistance = 160
): { tracked: TrackedObjectBox[]; nextId: number } {
  const usedPrevIds = new Set<number>();
  let nextId = nextIdStart;

  const tracked: TrackedObjectBox[] = detections.map((det) => {
    const [ymin, xmin, ymax, xmax] = det.box;
    const cx = (xmin + xmax) / 2;
    const cy = (ymin + ymax) / 2;

    let bestMatch: TrackedObjectBox | null = null;
    let bestDist = maxDistance;

    for (const prev of previousTracks) {
      if (usedPrevIds.has(prev.trackId) || prev.label !== det.label) continue;
      const dist = Math.hypot(cx - prev.centroidX, cy - prev.centroidY);
      if (dist <= bestDist) {
        bestDist = dist;
        bestMatch = prev;
      }
    }

    if (bestMatch) {
      usedPrevIds.add(bestMatch.trackId);
      return {
        ...det,
        trackId: bestMatch.trackId,
        centroidX: cx,
        centroidY: cy,
        displacementPxNorm: Number(bestDist.toFixed(1)),
      };
    }

    const assignedId = nextId++;
    return {
      ...det,
      trackId: assignedId,
      centroidX: cx,
      centroidY: cy,
      displacementPxNorm: 0,
    };
  });

  return { tracked, nextId };
}

/**
 * Converts a real server-side vision FrameAnalysisResponse into a TrafficSnapshot
 * strictly preserving sourceMode ('VIDEO' or 'WEBCAM') and using conservative
 * frame-based relative indicators.
 */
export function frameAnalysisToSnapshot(
  analysis: FrameAnalysisResponse,
  trackedObjects: TrackedObjectBox[],
  consecutiveFrameCount: number
): TrafficSnapshot {
  const counts = aggregateCountsFromDetections(analysis.objects);

  // Compute a conservative relative speed indicator from matched track displacement
  // (single-frame or first frame defaults to neutral 32 because real speed requires calibration).
  const matched = trackedObjects.filter((o) => o.displacementPxNorm > 0);
  const avgDisplacement =
    matched.length > 0
      ? matched.reduce((acc, o) => acc + o.displacementPxNorm, 0) / matched.length
      : 0;
  const estimatedRelativeSpeed =
    matched.length > 0
      ? Math.min(98, Math.max(4, Math.round(avgDisplacement * 0.85)))
      : 32;

  return {
    id: `vis-${analysis.sourceMode.toLowerCase()}-${Date.now()}`,
    timestamp: analysis.analyzedAt,
    locationName: analysis.locationName,
    sourceMode: analysis.sourceMode,
    counts,
    roiOccupancyPct: Math.max(0, Math.min(100, Math.round(analysis.roiOccupancyPct))),
    queueLength: Math.max(0, Math.min(30, Math.round(analysis.queueLength))),
    emergencyPathBlocked: analysis.emergencyPathBlocked,
    movement: {
      relativeSpeedIndex: estimatedRelativeSpeed,
      persistenceFrames: Math.max(1, consecutiveFrameCount),
      wrongWayDetected: analysis.indicators.wrongWaySuspected,
      unsafeDistanceDetected: analysis.indicators.unsafeDistanceSuspected,
      suddenStopDetected: analysis.indicators.suddenStopSuspected,
      pedestrianCollisionRisk: analysis.indicators.pedestrianCollisionRisk,
      twoWheelerConflictRisk: analysis.indicators.twoWheelerConflictRisk,
    },
  };
}
