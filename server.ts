import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const HOST = '0.0.0.0';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_LABELS = new Set([
  'car',
  'motorcycle',
  'bus',
  'truck',
  'bicycle',
  'person',
  'ambulance',
  'fire_engine',
]);

const MAX_BASE64_LENGTH = 5_500_000; // ~4 MB raw image limit

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const FRAME_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    objects: {
      type: 'array',
      description: 'All detected road users and vehicles in the frame.',
      items: {
        type: 'object',
        properties: {
          label: {
            type: 'string',
            enum: [
              'car',
              'motorcycle',
              'bus',
              'truck',
              'bicycle',
              'person',
              'ambulance',
              'fire_engine',
            ],
          },
          confidence: {
            type: 'number',
            description: 'Estimated visual confidence between 0 and 1.',
          },
          box: {
            type: 'array',
            description: 'Normalized bounding box [ymin, xmin, ymax, xmax] scaled 0 to 1000.',
            items: { type: 'number' },
          },
        },
        required: ['label', 'confidence', 'box'],
      },
    },
    roiOccupancyPct: {
      type: 'number',
      description: 'Estimated percentage (0-100) of the visible road surface occupied by vehicles.',
    },
    queueLength: {
      type: 'number',
      description: 'Estimated count of queued/stopped vehicles in the primary lane (0-30).',
    },
    emergencyPathBlocked: {
      type: 'boolean',
      description: 'True only if an ambulance or fire_engine appears visibly blocked by surrounding traffic.',
    },
    indicators: {
      type: 'object',
      properties: {
        wrongWaySuspected: { type: 'boolean' },
        unsafeDistanceSuspected: { type: 'boolean' },
        suddenStopSuspected: { type: 'boolean' },
        pedestrianCollisionRisk: { type: 'boolean' },
        twoWheelerConflictRisk: { type: 'boolean' },
      },
      required: [
        'wrongWaySuspected',
        'unsafeDistanceSuspected',
        'suddenStopSuspected',
        'pedestrianCollisionRisk',
        'twoWheelerConflictRisk',
      ],
    },
    sceneSummary: {
      type: 'string',
      description: 'One concise plain-language sentence describing the observed traffic frame.',
    },
  },
  required: [
    'objects',
    'roiOccupancyPct',
    'queueLength',
    'emergencyPathBlocked',
    'indicators',
    'sceneSummary',
  ],
};

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeAnalysisPayload(raw: Record<string, unknown>) {
  const rawObjects = Array.isArray(raw.objects) ? raw.objects : [];
  const objects = rawObjects
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const label = String(item.label ?? '').toLowerCase();
      if (!ALLOWED_LABELS.has(label)) return null;
      const boxArr = Array.isArray(item.box) ? item.box : [];
      if (boxArr.length !== 4) return null;
      const ymin = clampNumber(boxArr[0], 0, 1000);
      const xmin = clampNumber(boxArr[1], 0, 1000);
      const ymax = clampNumber(boxArr[2], 0, 1000);
      const xmax = clampNumber(boxArr[3], 0, 1000);
      if (ymax <= ymin || xmax <= xmin) return null;
      return {
        label,
        confidence: Number(clampNumber(item.confidence, 0, 1, 0.5).toFixed(2)),
        box: [Math.round(ymin), Math.round(xmin), Math.round(ymax), Math.round(xmax)] as [
          number,
          number,
          number,
          number
        ],
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 60);

  const ind =
    raw.indicators && typeof raw.indicators === 'object'
      ? (raw.indicators as Record<string, unknown>)
      : {};

  return {
    objects,
    roiOccupancyPct: Math.round(clampNumber(raw.roiOccupancyPct, 0, 100, 0)),
    queueLength: Math.round(clampNumber(raw.queueLength, 0, 30, 0)),
    emergencyPathBlocked: Boolean(raw.emergencyPathBlocked),
    indicators: {
      wrongWaySuspected: Boolean(ind.wrongWaySuspected),
      unsafeDistanceSuspected: Boolean(ind.unsafeDistanceSuspected),
      suddenStopSuspected: Boolean(ind.suddenStopSuspected),
      pedestrianCollisionRisk: Boolean(ind.pedestrianCollisionRisk),
      twoWheelerConflictRisk: Boolean(ind.twoWheelerConflictRisk),
    },
    sceneSummary:
      typeof raw.sceneSummary === 'string' && raw.sceneSummary.trim().length > 0
        ? raw.sceneSummary.trim().slice(0, 320)
        : 'Frame analyzed with no notable summary returned.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      visionConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/analyze-frame', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          'Vision analysis API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      imageBase64?: unknown;
      mimeType?: unknown;
      sourceMode?: unknown;
      locationName?: unknown;
    };

    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    const rawBase64 =
      typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const sourceMode =
      body.sourceMode === 'WEBCAM' || body.sourceMode === 'VIDEO'
        ? body.sourceMode
        : 'VIDEO';
    const locationName =
      typeof body.locationName === 'string' && body.locationName.trim().length > 0
        ? body.locationName.trim().slice(0, 120)
        : 'Uploaded Camera Feed';

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported image format. Use JPEG, PNG, or WebP frames.',
      });
      return;
    }

    // Strip optional data URL prefix if client included it
    const base64Data = rawBase64.includes(',')
      ? rawBase64.slice(rawBase64.indexOf(',') + 1)
      : rawBase64;

    if (!base64Data || base64Data.length > MAX_BASE64_LENGTH) {
      res.status(400).json({
        error: 'Frame payload is empty or exceeds the maximum allowed size (~4 MB).',
      });
      return;
    }

    try {
      const startMs = Date.now();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a careful traffic computer-vision analyzer. Inspect ONLY what is clearly visible in this single traffic frame. Detect objects strictly from the 8 allowed classes (car, motorcycle, bus, truck, bicycle, person, ambulance, fire_engine). Do NOT hallucinate emergency vehicles unless clearly marked as an ambulance or fire engine. Return normalized bounding boxes [ymin, xmin, ymax, xmax] scaled 0..1000. Remember single-frame images cannot confirm true speed or guaranteed accidents; mark risk indicators conservatively based only on visible cues.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: `Analyze this ${sourceMode.toLowerCase()} traffic frame from "${locationName}". Return all visible vehicles and persons with bounding boxes, road occupancy percentage, approximate queue length, and conservative visible risk indicators.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: FRAME_ANALYSIS_SCHEMA,
        },
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Vision model returned an empty response for this frame.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const sanitized = sanitizeAnalysisPayload(parsed);

      res.json({
        ...sanitized,
        sourceMode,
        locationName,
        analyzedAt: new Date().toISOString(),
        processingMs: Date.now() - startMs,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Frame analysis failed.';
      const status =
        message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
          ? 429
          : message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
          ? 403
          : 500;

      res.status(status).json({
        error:
          status === 429
            ? 'Vision API quota limit reached. Pause auto-analyze or try again shortly.'
            : status === 403
            ? 'Vision API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.'
            : `Frame analysis error: ${message}`,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`AI Traffic Guardian server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
