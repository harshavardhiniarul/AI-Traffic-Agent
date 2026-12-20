import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  ScanEye,
  ShieldAlert,
  Siren,
  Square,
  Upload,
} from 'lucide-react';
import { CAMERA_PROFILES, SYSTEM_DISCLAIMERS } from '../config/trafficConfig';
import { buildPriorityDecisionPlan, evaluateTrafficDecision } from '../engine';
import { CORRIDOR_JUNCTIONS } from '../map/corridorNetwork';
import {
  assignSimpleTrackIds,
  frameAnalysisToSnapshot,
} from '../vision/frameAdapter';
import {
  CameraConfig,
  CameraProfileId,
  CorridorClearanceStatus,
  DecisionResult,
  DetectedObjectBox,
  FrameAnalysisResponse,
  ObjectClassKey,
  PriorityTier,
  RiskLevel,
  TrackedObjectBox,
  TrafficSnapshot,
} from '../types/traffic';

interface VideoAnalyzerPanelProps {
  config: CameraConfig;
  clearanceMap: Record<string, CorridorClearanceStatus>;
  onSelectProfile: (profileId: CameraProfileId) => void;
  onUpdateClearance: (junctionId: string, status: CorridorClearanceStatus) => void;
  onAnalysisResult: (snapshot: TrafficSnapshot, decision: DecisionResult) => void;
  onOpenMap: () => void;
  onOpenIncidents: () => void;
}

const TIER_FOR_CLASS: Record<ObjectClassKey, PriorityTier> = {
  ambulance: 'P1',
  fire_engine: 'P1',
  person: 'P2',
  motorcycle: 'P2',
  bicycle: 'P2',
  bus: 'P3',
  truck: 'P3',
  car: 'P4',
};

const TIER_STYLES: Record<PriorityTier, { text: string; box: string }> = {
  P1: { text: 'text-red-800', box: '#dc2626' },
  P2: { text: 'text-amber-800', box: '#d97706' },
  P3: { text: 'text-sky-800', box: '#0369a1' },
  P4: { text: 'text-slate-700', box: '#334155' },
};

const RISK_TEXT: Record<RiskLevel, string> = {
  LOW: 'text-emerald-800',
  MEDIUM: 'text-amber-800',
  HIGH: 'text-orange-800',
  CRITICAL: 'text-red-800',
};

const POLICY_TIERS: Array<{ tier: PriorityTier; title: string; examples: string; rule: string }> = [
  {
    tier: 'P1',
    title: 'Critical Emergency',
    examples: 'Ambulance · Fire Engine',
    rule: 'Always cleared first to protect life-safety and crash-victim response time.',
  },
  {
    tier: 'P2',
    title: 'Vulnerable Road Users',
    examples: 'Pedestrians · Motorcycles · Bicycles',
    rule: 'Protected before enclosed cars whenever crossing or lateral conflicts appear.',
  },
  {
    tier: 'P3',
    title: 'Heavy / High-Impact',
    examples: 'Public Bus · Cargo Truck',
    rule: 'Given braking-distance caution and space due to passenger load and mass.',
  },
  {
    tier: 'P4',
    title: 'Standard Passenger Flow',
    examples: 'Cars & Solo Vehicles',
    rule: 'Held or diverted manually when higher-priority tiers need corridor clearance.',
  },
];

export function VideoAnalyzerPanel({
  config,
  clearanceMap,
  onSelectProfile,
  onUpdateClearance,
  onAnalysisResult,
  onOpenMap,
  onOpenIncidents,
}: VideoAnalyzerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isScanningRef = useRef(false);
  const prevTracksRef = useRef<TrackedObjectBox[]>([]);
  const nextTrackIdRef = useRef(1);
  const frameCountRef = useRef(0);

  const [selectedJunctionId, setSelectedJunctionId] = useState(CORRIDOR_JUNCTIONS[0].id);
  const [customMediaUrl, setCustomMediaUrl] = useState<string | null>(null);
  const [mediaIsImage, setMediaIsImage] = useState(false);
  const [mediaFileName, setMediaFileName] = useState<string | null>(null);
  const [webcamActive, setWebcamActive] = useState(false);
  const [showBoxes, setShowBoxes] = useState(true);
  const [autoAnalyze, setAutoAnalyze] = useState(false);
  const [intervalSec, setIntervalSec] = useState(4);
  const [highlightedClass, setHighlightedClass] = useState<ObjectClassKey | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [visionSummary, setVisionSummary] = useState<string | null>(null);
  const [lastProcessingMs, setLastProcessingMs] = useState<number | null>(null);
  const [analyzedFrames, setAnalyzedFrames] = useState(0);

  const [snapshot, setSnapshot] = useState<TrafficSnapshot | null>(null);
  const [detectedBoxes, setDetectedBoxes] = useState<DetectedObjectBox[]>([]);
  const [decision, setDecision] = useState<DecisionResult | null>(null);

  const selectedJunction =
    CORRIDOR_JUNCTIONS.find((j) => j.id === selectedJunctionId) ?? CORRIDOR_JUNCTIONS[0];
  const currentClearance: CorridorClearanceStatus =
    clearanceMap[selectedJunction.id] ?? 'Monitoring';

  const priorityPlan = useMemo(() => {
    if (!snapshot || !decision) return null;
    return buildPriorityDecisionPlan(snapshot, decision);
  }, [snapshot, decision]);

  const currentExpandedId =
    expandedItemId && priorityPlan?.queue.some((i) => i.id === expandedItemId)
      ? expandedItemId
      : priorityPlan?.leadItem?.id ?? null;

  const stopWebcam = useCallback(() => {
    setAutoAnalyze(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWebcamActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopWebcam();
      if (customMediaUrl) {
        URL.revokeObjectURL(customMediaUrl);
      }
    };
  }, [stopWebcam, customMediaUrl]);

  const resetResults = () => {
    prevTracksRef.current = [];
    nextTrackIdRef.current = 1;
    frameCountRef.current = 0;
    setAnalyzedFrames(0);
    setSnapshot(null);
    setDetectedBoxes([]);
    setDecision(null);
    setVisionSummary(null);
    setLastProcessingMs(null);
    setHighlightedClass(null);
    setExpandedItemId(null);
    setScanError(null);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    stopWebcam();
    if (customMediaUrl) URL.revokeObjectURL(customMediaUrl);

    const url = URL.createObjectURL(file);
    setCustomMediaUrl(url);
    setMediaIsImage(file.type.startsWith('image/'));
    setMediaFileName(file.name);
    resetResults();
  };

  const handleStartWebcam = async () => {
    setScanError(null);
    setAutoAnalyze(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Webcam capture is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (customMediaUrl) {
        URL.revokeObjectURL(customMediaUrl);
        setCustomMediaUrl(null);
      }
      setMediaIsImage(false);
      setMediaFileName('Live Webcam');
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      resetResults();
      setWebcamActive(true);
    } catch (err) {
      setScanError(
        err instanceof Error
          ? `Webcam access denied or unavailable: ${err.message}`
          : 'Unable to access webcam device.'
      );
    }
  };

  const captureFrameBase64 = (): string | null => {
    const sourceEl = !webcamActive && mediaIsImage ? imgRef.current : videoRef.current;
    if (!sourceEl) return null;

    const naturalW =
      sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth : sourceEl.naturalWidth;
    const naturalH =
      sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight : sourceEl.naturalHeight;
    if (!naturalW || !naturalH) return null;

    const maxW = 960;
    const scale = Math.min(1, maxW / naturalW);
    const w = Math.round(naturalW * scale);
    const h = Math.round(naturalH * scale);

    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(sourceEl, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.82);
  };

  const analyzeCurrentFrame = useCallback(async () => {
    if (isScanningRef.current) return;
    const dataUrl = captureFrameBase64();
    if (!dataUrl) {
      setScanError('Upload a traffic video or photo (or start your webcam) before analyzing.');
      return;
    }

    isScanningRef.current = true;
    setIsScanning(true);
    setScanError(null);

    const sourceMode = webcamActive ? 'WEBCAM' : 'VIDEO';
    try {
      const response = await fetch('/api/analyze-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
          sourceMode,
          locationName: selectedJunction.name,
        }),
      });

      const payload = (await response.json()) as FrameAnalysisResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || `Server error (${response.status})`);
      }

      const { tracked, nextId } = assignSimpleTrackIds(
        payload.objects,
        prevTracksRef.current,
        nextTrackIdRef.current
      );
      prevTracksRef.current = tracked;
      nextTrackIdRef.current = nextId;
      frameCountRef.current += 1;

      const nextSnapshot = frameAnalysisToSnapshot(
        payload,
        tracked,
        frameCountRef.current
      );
      const nextDecision = evaluateTrafficDecision(nextSnapshot, config);

      setAnalyzedFrames(frameCountRef.current);
      setSnapshot(nextSnapshot);
      setDetectedBoxes(payload.objects);
      setDecision(nextDecision);
      setVisionSummary(payload.sceneSummary);
      setLastProcessingMs(payload.processingMs);
      setHighlightedClass(null);
      setExpandedItemId(null);
      onAnalysisResult(nextSnapshot, nextDecision);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to analyze this frame.'
      );
      setAutoAnalyze(false);
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  }, [config, webcamActive, selectedJunction.name, onAnalysisResult]);

  useEffect(() => {
    if (!autoAnalyze) return;
    const timer = window.setInterval(() => {
      void analyzeCurrentFrame();
    }, Math.max(2500, intervalSec * 1000));
    return () => window.clearInterval(timer);
  }, [autoAnalyze, intervalSec, analyzeCurrentFrame]);

  const hasMedia = webcamActive || Boolean(customMediaUrl);

  return (
    <div className="space-y-6">
      {/* Upload & Camera Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Traffic Video Analysis & Priority Decisions
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Upload a traffic video or road photo (or use your webcam) to detect vehicles, rank priority from P1 to P4, and explain recommended actions for traffic police.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Upload Video / Photo
              <input
                type="file"
                accept="video/*,image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            {webcamActive ? (
              <button
                type="button"
                onClick={stopWebcam}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                Stop Webcam
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartWebcam}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                Use Webcam
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="analyzer-junction"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Junction Location (syncs to Corridor Map)
            </label>
            <select
              id="analyzer-junction"
              value={selectedJunctionId}
              onChange={(e) => setSelectedJunctionId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg"
            >
              {CORRIDOR_JUNCTIONS.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="analyzer-profile"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Road Profile
            </label>
            <select
              id="analyzer-profile"
              value={config.profileId}
              onChange={(e) => onSelectProfile(e.target.value as CameraProfileId)}
              className="w-full px-2.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg"
            >
              {Object.values(CAMERA_PROFILES).map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.profileLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasMedia || isScanning}
              onClick={() => void analyzeCurrentFrame()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {isScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ScanEye className="w-3.5 h-3.5" />
              )}
              {isScanning ? 'Analyzing...' : 'Analyze Frame'}
            </button>

            <button
              type="button"
              disabled={!hasMedia || mediaIsImage}
              onClick={() => setAutoAnalyze((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                autoAnalyze
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {autoAnalyze ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoAnalyze ? `Auto (${intervalSec}s)` : 'Auto Analyze'}
            </button>

            <select
              aria-label="Auto-analyze interval"
              value={intervalSec}
              onChange={(e) => setIntervalSec(Number(e.target.value))}
              className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value={3}>3s</option>
              <option value={4}>4s</option>
              <option value={6}>6s</option>
            </select>

            <button
              type="button"
              onClick={() => setShowBoxes((b) => !b)}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              {showBoxes ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Boxes
            </button>
          </div>
        </div>
      </section>

      {scanError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-900"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{scanError}</span>
        </div>
      )}

      {/* Main Layout: Video Player + Bounding Boxes (7) | Priority Queue & Officer Decisions (5) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden">
              {!hasMedia && (
                <label className="cursor-pointer w-full h-full flex flex-col items-center justify-center px-6 text-center hover:bg-slate-900 transition-colors">
                  <div className="w-12 h-12 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center mb-3">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-base font-semibold text-white">
                    Upload a traffic video or road image to start
                  </p>
                  <p className="mt-1.5 text-xs text-slate-400 max-w-sm leading-relaxed">
                    Supports MP4, WebM, MOV, JPG, PNG, and WebP. Click anywhere here to pick a file from your device, or use your webcam above.
                  </p>
                  <input
                    type="file"
                    accept="video/*,image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              )}

              {!webcamActive && mediaIsImage && customMediaUrl && (
                <img
                  ref={imgRef}
                  src={customMediaUrl}
                  alt="Uploaded traffic frame"
                  className="w-full h-full object-contain"
                />
              )}

              <video
                ref={videoRef}
                src={!webcamActive && !mediaIsImage ? customMediaUrl ?? undefined : undefined}
                controls={!webcamActive && !mediaIsImage && Boolean(customMediaUrl)}
                muted
                playsInline
                className={`w-full h-full object-contain ${
                  !hasMedia || (!webcamActive && mediaIsImage) ? 'hidden' : 'block'
                }`}
              />

              {/* Bounding boxes scaled cleanly in % over the frame */}
              {hasMedia && showBoxes && detectedBoxes.length > 0 && (
                <div className="pointer-events-none absolute inset-0">
                  {detectedBoxes.map((obj, idx) => {
                    const [ymin, xmin, ymax, xmax] = obj.box;
                    const tier = TIER_FOR_CLASS[obj.label];
                    const color = TIER_STYLES[tier].box;
                    const dimmed =
                      highlightedClass !== null && highlightedClass !== obj.label;
                    return (
                      <div
                        key={`${obj.label}-${idx}`}
                        style={{
                          top: `${ymin / 10}%`,
                          left: `${xmin / 10}%`,
                          width: `${(xmax - xmin) / 10}%`,
                          height: `${(ymax - ymin) / 10}%`,
                          borderColor: color,
                          opacity: dimmed ? 0.2 : 1,
                        }}
                        className="absolute border-2 rounded-xs transition-opacity duration-150"
                      >
                        <span
                          style={{ backgroundColor: color }}
                          className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white whitespace-nowrap rounded-xs leading-none"
                        >
                          {tier} {obj.label.replace('_', ' ')} {Math.round(obj.confidence * 100)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="truncate font-medium text-slate-800">
                {mediaFileName ?? 'No file selected'}
                {snapshot ? ` · ${snapshot.sourceMode}` : ''}
              </span>
              <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap">
                Frames analyzed: {analyzedFrames}
                {lastProcessingMs ? ` · ${lastProcessingMs} ms` : ''}
              </span>
            </div>
          </div>

          {visionSummary && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900">Observed scene:</strong> {visionSummary}
            </div>
          )}

          {decision && snapshot && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Risk Level</p>
                <p className={`mt-1 font-display text-lg font-bold ${RISK_TEXT[decision.riskLevel]}`}>
                  {decision.riskLevel}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-slate-500">
                  {decision.riskScore} / 100 pts
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Traffic Density</p>
                <p className="mt-1 font-display text-lg font-bold text-slate-900">
                  {decision.density.level}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-slate-500">
                  {snapshot.roiOccupancyPct}% occupancy
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Vehicles</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {decision.density.totalVehicles}
                </p>
                <p className="font-mono text-[11px] tabular-nums text-slate-500">
                  queue {snapshot.queueLength} slots
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Vulnerable Users</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                  {decision.density.vulnerableUserCount}
                </p>
                <p className="text-[11px] text-slate-500">person + 2-wheeler</p>
              </div>
            </div>
          )}
        </section>

        {/* Right: Ranked Vehicle Priority & Explainable Decisions */}
        <section className="xl:col-span-5 space-y-4">
          {!priorityPlan || !decision ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Waiting for Video Analysis
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                After you upload a traffic video or road photo and click <strong>Analyze Frame</strong>, this panel will rank detected vehicles by priority (P1 → P4), recommend the preferred police action, and explain why each group takes precedence.
              </p>
              <div className="pt-3 border-t border-slate-200 space-y-2 text-xs text-slate-600">
                {POLICY_TIERS.map((p) => (
                  <div key={p.tier} className="flex gap-2">
                    <span className={`font-mono font-bold shrink-0 ${TIER_STYLES[p.tier].text}`}>
                      {p.tier}
                    </span>
                    <span>
                      <strong className="text-slate-900">{p.title}</strong> ({p.examples})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div
                className={`rounded-xl border p-5 ${
                  priorityPlan.leadItem?.tier === 'P1'
                    ? 'bg-red-50 border-red-200'
                    : priorityPlan.leadItem?.tier === 'P2'
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  {priorityPlan.leadItem?.tier === 'P1' ? (
                    <Siren className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5 text-slate-800 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-slate-700">
                      {priorityPlan.leadItem
                        ? `First Action · ${priorityPlan.leadItem.tier} ${priorityPlan.leadItem.tierLabel}`
                        : 'Monitoring Status'}
                    </p>
                    <h2 className="mt-1 font-display text-base font-bold text-slate-900 leading-snug">
                      {priorityPlan.primaryDirective}
                    </h2>
                    <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                      {priorityPlan.overallRationale}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-slate-900/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClearance(selectedJunction.id, 'Clearance Requested')
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        currentClearance === 'Clearance Requested'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Notify Field Officer
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClearance(selectedJunction.id, 'Cleared by Police')
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        currentClearance === 'Cleared by Police'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Cleared
                    </button>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-slate-700">
                    {currentClearance}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Priority Queue & Decision Explanation
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {priorityPlan.queue.length} groups
                  </span>
                </div>

                {priorityPlan.queue.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">
                    No vehicles or pedestrians were detected in this frame.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {priorityPlan.queue.map((item) => {
                      const expanded = currentExpandedId === item.id;
                      const isHighlighted = highlightedClass === item.objectClass;
                      return (
                        <div key={item.id} className={expanded ? 'bg-slate-50/80' : 'bg-white'}>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedItemId(item.id);
                              setHighlightedClass((prev) =>
                                prev === item.objectClass ? null : item.objectClass
                              );
                            }}
                            className="w-full text-left px-5 py-3.5 hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-xs tabular-nums text-slate-400">
                                  #{item.rank}
                                </span>
                                <span
                                  className={`font-mono text-xs font-bold ${TIER_STYLES[item.tier].text}`}
                                >
                                  {item.tier}
                                </span>
                                <span className="text-sm font-semibold text-slate-900 truncate">
                                  {item.label}
                                </span>
                                <span className="font-mono text-xs tabular-nums text-slate-500">
                                  ×{item.count}
                                </span>
                              </div>
                              <span className="font-mono text-xs tabular-nums text-slate-600 shrink-0">
                                {isHighlighted ? 'Highlighted' : `Score ${item.priorityScore}`}
                              </span>
                            </div>
                            <p className="mt-1 pl-7 text-xs text-slate-600 line-clamp-2">
                              {item.preferredAction}
                            </p>
                          </button>

                          {expanded && (
                            <div className="px-5 pb-4 pl-12 space-y-2 text-xs leading-relaxed">
                              <div>
                                <span className="font-semibold text-slate-900">
                                  Why prioritized:
                                </span>{' '}
                                <span className="text-slate-700">{item.whyPrioritized}</span>
                              </div>
                              <div>
                                <span className="font-semibold text-slate-900">
                                  Lower-priority traffic:
                                </span>{' '}
                                <span className="text-slate-700">{item.tradeoffExplanation}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={onOpenMap}
                    className="font-medium text-slate-900 hover:underline underline-offset-2"
                  >
                    View on Corridor Map
                  </button>
                  <button
                    type="button"
                    onClick={onOpenIncidents}
                    className="font-medium text-slate-700 hover:text-slate-900 hover:underline underline-offset-2"
                  >
                    Open Incidents
                  </button>
                </div>
              </div>

              {decision.factors.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
                  <h3 className="font-display text-sm font-semibold text-slate-900 pb-2 border-b border-slate-200">
                    Detected Risk Factors ({decision.factors.length})
                  </h3>
                  {decision.factors.map((f) => (
                    <div key={f.id} className="text-xs leading-relaxed">
                      <span className="font-semibold text-slate-900">{f.title}</span>{' '}
                      <span className="font-mono text-slate-500">({f.severity}, +{f.points} pts)</span>
                      <p className="text-slate-600">{f.explanation}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Disclaimers */}
      <section className="bg-white border border-slate-200 rounded-xl px-5 py-4 text-xs text-slate-600 leading-relaxed space-y-1">
        <p>{SYSTEM_DISCLAIMERS.humanAuthority}</p>
        <p>{SYSTEM_DISCLAIMERS.uncalibratedCamera}</p>
      </section>
    </div>
  );
}
