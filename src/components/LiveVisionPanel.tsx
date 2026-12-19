import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  ShieldAlert,
  Siren,
  Square,
  Upload,
} from 'lucide-react';
import { CAMERA_PROFILES } from '../config/trafficConfig';
import { evaluateTrafficDecision } from '../engine';
import {
  assignSimpleTrackIds,
  frameAnalysisToSnapshot,
} from '../vision/frameAdapter';
import {
  CameraConfig,
  CameraProfileId,
  DecisionResult,
  FrameAnalysisResponse,
  ObjectClassKey,
  RiskLevel,
  TrackedObjectBox,
  TrafficSnapshot,
} from '../types/traffic';

interface LiveVisionPanelProps {
  config: CameraConfig;
  onSelectProfile: (profileId: CameraProfileId) => void;
  onAnalysisResult: (snapshot: TrafficSnapshot, decision: DecisionResult) => void;
  onOpenIncidents: () => void;
}

type InputKind = 'VIDEO' | 'WEBCAM';

const BOX_COLORS: Record<ObjectClassKey, string> = {
  ambulance: '#dc2626',
  fire_engine: '#b91c1c',
  person: '#d97706',
  motorcycle: '#0284c7',
  bicycle: '#0369a1',
  bus: '#334155',
  truck: '#475569',
  car: '#0f172a',
};

const RISK_TEXT: Record<RiskLevel, string> = {
  LOW: 'text-emerald-800',
  MEDIUM: 'text-amber-800',
  HIGH: 'text-orange-800',
  CRITICAL: 'text-red-800',
};

const RISK_BOX: Record<RiskLevel, string> = {
  LOW: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  MEDIUM: 'bg-amber-50 border-amber-200 text-amber-900',
  HIGH: 'bg-orange-50 border-orange-200 text-orange-900',
  CRITICAL: 'bg-red-50 border-red-200 text-red-900',
};

export function LiveVisionPanel({
  config,
  onSelectProfile,
  onAnalysisResult,
  onOpenIncidents,
}: LiveVisionPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isAnalyzingRef = useRef(false);
  const prevTracksRef = useRef<TrackedObjectBox[]>([]);
  const nextTrackIdRef = useRef(1);
  const frameCountRef = useRef(0);

  const [inputKind, setInputKind] = useState<InputKind>('VIDEO');
  const [locationName, setLocationName] = useState('Central Hospital Junction');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaIsImage, setMediaIsImage] = useState(false);
  const [webcamActive, setWebcamActive] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [autoAnalyze, setAutoAnalyze] = useState(false);
  const [intervalSec, setIntervalSec] = useState(4);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastAnalysis, setLastAnalysis] = useState<FrameAnalysisResponse | null>(null);
  const [trackedObjects, setTrackedObjects] = useState<TrackedObjectBox[]>([]);
  const [lastDecision, setLastDecision] = useState<DecisionResult | null>(null);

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
      if (mediaUrl) {
        URL.revokeObjectURL(mediaUrl);
      }
    };
  }, [stopWebcam, mediaUrl]);

  const drawOverlay = useCallback(
    (objects: TrackedObjectBox[]) => {
      const canvas = overlayCanvasRef.current;
      const sourceEl =
        inputKind === 'VIDEO' && mediaIsImage ? imgRef.current : videoRef.current;
      if (!canvas || !sourceEl) return;

      const width =
        sourceEl instanceof HTMLVideoElement
          ? sourceEl.videoWidth || 640
          : sourceEl.naturalWidth || 640;
      const height =
        sourceEl instanceof HTMLVideoElement
          ? sourceEl.videoHeight || 360
          : sourceEl.naturalHeight || 360;

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, width, height);
      if (!showOverlay) return;

      // Dashed ROI corridor zone (bottom 72% perspective trapezoid)
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.fillStyle = 'rgba(15,23,42,0.08)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(width * 0.14, height * 0.34);
      ctx.lineTo(width * 0.86, height * 0.34);
      ctx.lineTo(width * 0.98, height * 0.98);
      ctx.lineTo(width * 0.02, height * 0.98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Object bounding boxes + track ID + class + confidence
      for (const obj of objects) {
        const [ymin, xmin, ymax, xmax] = obj.box;
        const x = (xmin / 1000) * width;
        const y = (ymin / 1000) * height;
        const w = ((xmax - xmin) / 1000) * width;
        const h = ((ymax - ymin) / 1000) * height;
        const color = BOX_COLORS[obj.label] ?? '#0f172a';

        ctx.strokeStyle = color;
        ctx.lineWidth =
          obj.label === 'ambulance' || obj.label === 'fire_engine' ? 3.5 : 2;
        ctx.strokeRect(x, y, w, h);

        const text = `#${obj.trackId} ${obj.label.replace('_', ' ')} ${Math.round(
          obj.confidence * 100
        )}%`;
        ctx.font = '600 12px "IBM Plex Mono", monospace';
        const metrics = ctx.measureText(text);
        const padX = 5;
        const boxH = 18;
        const labelY = y >= boxH + 2 ? y - boxH : y;

        ctx.fillStyle = color;
        ctx.fillRect(x, labelY, metrics.width + padX * 2, boxH);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, x + padX, labelY + 13);
      }
    },
    [inputKind, mediaIsImage, showOverlay]
  );

  useEffect(() => {
    drawOverlay(trackedObjects);
  }, [trackedObjects, showOverlay, drawOverlay]);

  const resetTracking = () => {
    prevTracksRef.current = [];
    nextTrackIdRef.current = 1;
    frameCountRef.current = 0;
    setTrackedObjects([]);
    setLastAnalysis(null);
    setLastDecision(null);
    setErrorMsg(null);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    stopWebcam();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);

    const isImg = file.type.startsWith('image/');
    const url = URL.createObjectURL(file);
    setInputKind('VIDEO');
    setMediaIsImage(isImg);
    setMediaUrl(url);
    resetTracking();
  };

  const handleStartWebcam = async () => {
    setErrorMsg(null);
    setAutoAnalyze(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Webcam capture is not supported in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setInputKind('WEBCAM');
      setMediaIsImage(false);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      resetTracking();
      setWebcamActive(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to access webcam device.';
      setErrorMsg(`Webcam access denied or unavailable: ${message}`);
    }
  };

  const captureCurrentFrameBase64 = (): string | null => {
    const sourceEl =
      inputKind === 'VIDEO' && mediaIsImage ? imgRef.current : videoRef.current;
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
    if (isAnalyzingRef.current) return;
    const dataUrl = captureCurrentFrameBase64();
    if (!dataUrl) {
      setErrorMsg(
        inputKind === 'WEBCAM'
          ? 'Start the webcam before analyzing a frame.'
          : 'Upload a traffic video or image first to analyze a frame.'
      );
      return;
    }

    isAnalyzingRef.current = true;
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/analyze-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: 'image/jpeg',
          sourceMode: inputKind,
          locationName,
        }),
      });

      const payload = (await response.json()) as FrameAnalysisResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || `Server returned status ${response.status}`);
      }

      const { tracked, nextId } = assignSimpleTrackIds(
        payload.objects,
        prevTracksRef.current,
        nextTrackIdRef.current
      );
      prevTracksRef.current = tracked;
      nextTrackIdRef.current = nextId;
      frameCountRef.current += 1;

      const snapshot = frameAnalysisToSnapshot(
        payload,
        tracked,
        frameCountRef.current
      );
      const decision = evaluateTrafficDecision(snapshot, config);

      setLastAnalysis(payload);
      setTrackedObjects(tracked);
      setLastDecision(decision);
      onAnalysisResult(snapshot, decision);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Frame analysis request failed.';
      setErrorMsg(message);
      setAutoAnalyze(false);
    } finally {
      isAnalyzingRef.current = false;
      setIsAnalyzing(false);
    }
  }, [config, inputKind, locationName, onAnalysisResult]);

  // Auto-analyze loop for continuous video/webcam frames
  useEffect(() => {
    if (!autoAnalyze) return;
    const timer = window.setInterval(() => {
      void analyzeCurrentFrame();
    }, Math.max(2500, intervalSec * 1000));
    return () => window.clearInterval(timer);
  }, [autoAnalyze, intervalSec, analyzeCurrentFrame]);

  const hasMedia = inputKind === 'WEBCAM' ? webcamActive : Boolean(mediaUrl);

  return (
    <div className="space-y-6">
      {/* Header & Input Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Live Video & Webcam Analysis
            </h1>
            <p className="mt-1 text-sm text-slate-600 max-w-2xl">
              Upload a prerecorded traffic video/image or start your webcam to run real server-side vision detection. All results are tagged <span className="font-mono font-medium text-slate-900">{inputKind}</span> (never mixed with <span className="font-mono">SIMULATED</span> presets).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Upload Video / Image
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

        <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label
              htmlFor="vision-location"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Camera Location (syncs to Map & Log)
            </label>
            <input
              id="vision-location"
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label
              htmlFor="vision-profile"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Camera View Profile
            </label>
            <select
              id="vision-profile"
              value={config.profileId}
              onChange={(e) => onSelectProfile(e.target.value as CameraProfileId)}
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg"
            >
              {Object.values(CAMERA_PROFILES).map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.profileLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasMedia || isAnalyzing}
              onClick={() => void analyzeCurrentFrame()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {isAnalyzing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isAnalyzing ? 'Analyzing...' : 'Analyze Frame'}
            </button>

            <button
              type="button"
              disabled={!hasMedia}
              onClick={() => setAutoAnalyze((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                autoAnalyze
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {autoAnalyze ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoAnalyze ? `Auto (${intervalSec}s)` : 'Auto Loop'}
            </button>

            <button
              type="button"
              onClick={() => setShowOverlay((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              aria-label="Toggle bounding box overlay"
            >
              {showOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Boxes
            </button>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-900"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Split: Video Canvas | Live Detection Readout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-medium text-slate-900">
              Source: {inputKind} · {mediaIsImage ? 'Image Snapshot' : inputKind === 'WEBCAM' ? 'Live Webcam' : 'Prerecorded Video'}
            </span>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                Interval
                <select
                  value={intervalSec}
                  onChange={(e) => setIntervalSec(Number(e.target.value))}
                  className="border border-slate-300 rounded px-1.5 py-0.5 text-[11px] bg-white"
                >
                  <option value={3}>3s</option>
                  <option value={4}>4s</option>
                  <option value={6}>6s</option>
                </select>
              </label>
              <span className="font-mono tabular-nums text-slate-500">
                {lastAnalysis ? `${lastAnalysis.processingMs} ms` : 'Idle'}
              </span>
            </div>
          </div>

          <div className="relative w-full aspect-video bg-slate-900 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center">
            {!hasMedia && (
              <div className="text-center px-6 py-10 max-w-sm">
                <Upload className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-100">
                  No video or camera source loaded
                </p>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Upload a traffic MP4 clip or road photo, or click <strong>Use Webcam</strong> to inspect real frames with bounding boxes and risk alerts.
                </p>
              </div>
            )}

            {inputKind === 'VIDEO' && mediaIsImage && mediaUrl && (
              <img
                ref={imgRef}
                src={mediaUrl}
                alt="Uploaded traffic frame for analysis"
                onLoad={() => drawOverlay(trackedObjects)}
                className="w-full h-full object-contain"
              />
            )}

            <video
              ref={videoRef}
              src={inputKind === 'VIDEO' && !mediaIsImage ? mediaUrl ?? undefined : undefined}
              controls={inputKind === 'VIDEO' && !mediaIsImage && Boolean(mediaUrl)}
              muted
              playsInline
              onLoadedMetadata={() => drawOverlay(trackedObjects)}
              className={`w-full h-full object-contain ${
                !hasMedia || (inputKind === 'VIDEO' && mediaIsImage) ? 'hidden' : 'block'
              }`}
            />

            {hasMedia && (
              <canvas
                ref={overlayCanvasRef}
                className="pointer-events-none absolute inset-0 w-full h-full object-contain"
              />
            )}
          </div>

          {lastAnalysis && (
            <p className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900">Observed scene:</strong>{' '}
              {lastAnalysis.sceneSummary}
            </p>
          )}
        </section>

        {/* Live Decision Readout */}
        <section className="xl:col-span-5 space-y-5">
          {!lastDecision ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Awaiting First Analyzed Frame
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Load a video clip, road image, or webcam feed and click <strong>Analyze Frame</strong> to run vehicle detection, ROI density classification, and explainable risk assessment.
              </p>
            </div>
          ) : (
            <>
              {lastDecision.isEmergencyPriority && (
                <div
                  role="alert"
                  className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4"
                >
                  <Siren className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-red-900">
                      {lastDecision.alertMessage}
                    </p>
                    <p className="mt-0.5 text-xs text-red-800">
                      Source: {lastDecision.sourceMode} (camera analysis)
                    </p>
                  </div>
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-500 pb-3 border-b border-slate-200">
                  <span>
                    Source: <strong className="text-slate-900">{lastDecision.sourceMode}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={onOpenIncidents}
                    className="text-slate-900 underline underline-offset-2 font-medium"
                  >
                    Open Incident Log
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Risk Level</p>
                    <p className={`mt-1 font-display text-lg font-bold ${RISK_TEXT[lastDecision.riskLevel]}`}>
                      {lastDecision.riskLevel}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-slate-500">
                      {lastDecision.riskScore} / 100 pts
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Density</p>
                    <p className="mt-1 font-display text-lg font-bold text-slate-900">
                      {lastDecision.density.level}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-slate-500">
                      {lastDecision.density.compositeScore} / 100
                    </p>
                  </div>
                </div>

                <div className={`rounded-lg border px-3.5 py-3 text-xs ${RISK_BOX[lastDecision.riskLevel]}`}>
                  <p className="font-semibold">{lastDecision.alertMessage}</p>
                  <p className="mt-1 opacity-90">{lastDecision.explanationSummary}</p>
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 mb-2">
                    <ShieldAlert className="w-3.5 h-3.5 text-slate-700" />
                    <span>Recommended Police Actions</span>
                  </div>
                  <ol className="space-y-1.5 text-xs text-slate-700">
                    {lastDecision.recommendedActions.map((act, idx) => (
                      <li key={act} className="flex gap-2">
                        <span className="font-mono tabular-nums text-slate-400">
                          0{idx + 1}.
                        </span>
                        <span>{act}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-baseline justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Detected Objects ({trackedObjects.length})
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500">
                    Tracked across frames
                  </span>
                </div>
                {trackedObjects.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    No vehicles or pedestrians detected in the last frame.
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {trackedObjects.map((obj) => (
                      <div
                        key={obj.trackId}
                        className="flex items-center justify-between px-4 py-2 font-mono tabular-nums"
                      >
                        <span className="text-slate-900">
                          #{obj.trackId} · {obj.label.replace('_', ' ')}
                        </span>
                        <span className="text-slate-500">
                          {Math.round(obj.confidence * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Uncalibrated camera note: Single-frame bounding boxes estimate relative road occupancy only. Real-world speed (km/h) and distance (meters) require calibrated camera homography.
          </p>
        </section>
      </div>
    </div>
  );
}
