import 'dotenv/config';
import crypto from 'crypto';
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
const IS_PROD = process.env.NODE_ENV === 'production';

const SESSION_COOKIE_NAME = 'atg_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 days
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'officers.json');

interface StoredOfficer {
  id: string;
  name: string;
  email: string;
  badgeId: string;
  station: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface PublicOfficer {
  id: string;
  name: string;
  email: string;
  badgeId: string;
  station: string;
}

function toPublicOfficer(u: StoredOfficer): PublicOfficer {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    badgeId: u.badgeId,
    station: u.station,
  };
}

function loadOfficers(): StoredOfficer[] {
  try {
    if (!fs.existsSync(USERS_FILE)) return [];
    const raw = fs.readFileSync(USERS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredOfficer[]) : [];
  } catch {
    return [];
  }
}

function saveOfficers(officers: StoredOfficer[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(USERS_FILE, JSON.stringify(officers, null, 2), 'utf-8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, storedHex: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHex, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function signSessionToken(officer: PublicOfficer): string {
  const payload = {
    sub: officer.id,
    name: officer.name,
    email: officer.email,
    badgeId: officer.badgeId,
    station: officer.station,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string | undefined): PublicOfficer | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      sub?: string;
      name?: string;
      email?: string;
      badgeId?: string;
      station?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.email || !payload.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      id: payload.sub,
      name: payload.name ?? 'Traffic Officer',
      email: payload.email,
      badgeId: payload.badgeId ?? '',
      station: payload.station ?? '',
    };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https' || IS_PROD;
  const flags = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https' || IS_PROD;
  const flags = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

function getAuthenticatedOfficer(req: Request): PublicOfficer | null {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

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
const MAX_BASE64_LENGTH = 5_500_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      visionConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // --- Authentication Routes ---
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = getAuthenticatedOfficer(req);
    res.json({ user });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const body = req.body as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      badgeId?: unknown;
      station?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const badgeId = typeof body.badgeId === 'string' ? body.badgeId.trim().slice(0, 40) : '';
    const station = typeof body.station === 'string' ? body.station.trim().slice(0, 100) : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!EMAIL_RE.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const officers = loadOfficers();
    if (officers.some((o) => o.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const newOfficer: StoredOfficer = {
      id: crypto.randomUUID(),
      name,
      email,
      badgeId: badgeId || `TP-${Math.floor(1000 + Math.random() * 9000)}`,
      station: station || 'Traffic Control Unit',
      salt,
      passwordHash: hashPassword(password, salt),
      createdAt: new Date().toISOString(),
    };

    officers.push(newOfficer);
    saveOfficers(officers);

    const publicOfficer = toPublicOfficer(newOfficer);
    setSessionCookie(req, res, signSessionToken(publicOfficer));
    res.status(201).json({ user: publicOfficer });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = req.body as { email?: unknown; password?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!EMAIL_RE.test(email) || !password) {
      res.status(400).json({ error: 'Enter both your email address and password.' });
      return;
    }

    const officers = loadOfficers();
    const match = officers.find((o) => o.email === email);
    if (!match || !verifyPassword(password, match.salt, match.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const publicOfficer = toPublicOfficer(match);
    setSessionCookie(req, res, signSessionToken(publicOfficer));
    res.json({ user: publicOfficer });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- Video / Webcam Frame Analysis Route (Protected) ---
  app.post('/api/analyze-frame', async (req: Request, res: Response) => {
    const officer = getAuthenticatedOfficer(req);
    if (!officer) {
      res.status(401).json({ error: 'Please sign in to analyze traffic footage.' });
      return;
    }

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

  const distDir = path.resolve(__dirname, 'dist');

  if (!IS_PROD) {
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
