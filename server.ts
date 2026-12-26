import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { z } from 'zod';
import {
  buildMatchFactSheet,
  computeMatchScorecard,
  isOverLocked,
  PREDICTION_BUCKETS,
} from './src/shared/cricket.ts';
import type { PredictionBucket } from './src/shared/types.ts';
import {
  createAuthMiddleware,
  hashPassword,
  issueToken,
  toPublicUser,
  verifyPassword,
} from './server/auth.ts';
import type { AuthenticatedRequest } from './server/auth.ts';
import { askTheMatch, moderateChatMessage } from './server/ai.ts';
import { simulator } from './server/simulator.ts';
import type { ForcedOutcome } from './server/simulator.ts';
import { store } from './server/store.ts';
import { wsHub } from './server/wsHub.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV !== 'development';

// Rate limit map: userId -> array of epoch ms timestamps (max 5 msgs per 10s window)
const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_PER_WINDOW = 5;
const chatRateBuckets = new Map<string, number[]>();

function checkChatRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = chatRateBuckets.get(userId) ?? [];
  const active = prev.filter((ts) => now - ts < CHAT_WINDOW_MS);
  if (active.length >= CHAT_MAX_PER_WINDOW) {
    const oldest = active[0];
    const retryAfterSec = Math.max(1, Math.ceil((CHAT_WINDOW_MS - (now - oldest)) / 1000));
    chatRateBuckets.set(userId, active);
    return { allowed: false, retryAfterSec };
  }
  active.push(now);
  chatRateBuckets.set(userId, active);
  return { allowed: true, retryAfterSec: 0 };
}

const signupSchema = z.object({
  email: z.string().email('Please provide a valid email address.').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(48),
});

const loginSchema = z.object({
  email: z.string().email('Please provide a valid email address.').max(120),
  password: z.string().min(1, 'Password is required.').max(128),
});

const claimAdminSchema = z.object({
  password: z.string().min(8, 'Admin password must be at least 8 characters.').max(128),
  name: z.string().trim().min(2).max(48).optional(),
});

const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]).default(1),
  over: z.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Message cannot exceed 280 characters.'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question.').max(240),
});

const simulateSchema = z.object({
  action: z.enum(['ball', 'pause', 'resume', 'reset']).optional(),
  outcome: z.enum(['0', '1', '2', '3', '4', '6', 'W', 'wd', 'nb']).optional(),
});

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const { requireAuth, requireAdmin } = createAuthMiddleware((id) => store.getUserById(id));

  // ---------------- Health Contract ----------------
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', uptimeSec: Math.floor(process.uptime()), activeMatches: store.listMatchRecords().length });
  });

  // ---------------- Auth & RBAC Contract ----------------
  app.get('/api/auth/admin-status', (_req, res) => {
    res.json({ configured: store.hasAdmin() });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    if (store.hasAdmin()) {
      res.status(409).json({ error: 'Admin account is already configured. Please sign in.' });
      return;
    }
    const parsed = claimAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input.' });
      return;
    }
    const adminEmail = 'admin@krikbuzz.live';
    const user = store.createUser(
      adminEmail,
      parsed.data.name || 'Match Admin',
      hashPassword(parsed.data.password),
      'admin'
    );
    const pub = toPublicUser(user);
    const token = issueToken(pub);
    res.status(201).json({ token, user: pub });
  });

  app.post('/api/auth/signup', (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup payload.' });
      return;
    }
    const { email, password, name } = parsed.data;
    if (store.getUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    // Sign-up ALWAYS creates a 'fan' role server-side (never trusts client role fields)
    const user = store.createUser(email, name, hashPassword(password), 'fan');
    const pub = toPublicUser(user);
    const token = issueToken(pub);
    res.status(201).json({ token, user: pub });
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login payload.' });
      return;
    }
    const { email, password } = parsed.data;
    const user = store.getUserByEmail(email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const pub = toPublicUser(user);
    const token = issueToken(pub);
    res.json({ token, user: pub });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ---------------- Matches & Sequenced Feed Contract ----------------
  app.get('/api/matches', (_req, res) => {
    const matches = store.listMatchRecords().map((m) => store.buildMatchSummary(m));
    res.json({ matches });
  });

  app.get('/api/matches/:id', (req, res) => {
    const match = store.getMatchRecord(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const balls = store.getBalls(match.id);
    res.json({
      match: store.buildMatchSummary(match),
      scorecard: computeMatchScorecard(match, balls),
      activeClients: wsHub.getClientCount(match.id),
    });
  });

  app.get('/api/matches/:id/balls', (req, res) => {
    const match = store.getMatchRecord(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const sinceParam = typeof req.query.since === 'string' ? Number.parseInt(req.query.since, 10) : 0;
    const since = Number.isFinite(sinceParam) && sinceParam >= 0 ? sinceParam : 0;
    const balls = store.getBallsSince(match.id, since);
    res.json({
      matchId: match.id,
      since,
      lastSeq: store.getBalls(match.id).at(-1)?.seq ?? 0,
      balls,
    });
  });

  // ---------------- Predictions & Leaderboard Contract ----------------
  app.get('/api/matches/:id/predictions/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const match = store.getMatchRecord(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const mine = store
      .getPredictions(match.id)
      .filter((p) => p.userId === req.user!.id)
      .slice(-20)
      .reverse();
    res.json({ predictions: mine });
  });

  app.post('/api/matches/:id/predictions', requireAuth, (req: AuthenticatedRequest, res) => {
    const match = store.getMatchRecord(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const parsed = predictionSchema.safeParse({
      innings: req.body?.innings !== undefined ? Number(req.body.innings) : 1,
      over: req.body?.over !== undefined ? Number(req.body.over) : NaN,
      bucket: req.body?.bucket,
    });
    if (!parsed.success) {
      res.status(400).json({
        error: `Invalid prediction. Use innings 1 or 2, valid over number, and bucket one of ${PREDICTION_BUCKETS.join(', ')}.`,
      });
      return;
    }

    const { innings, over, bucket } = parsed.data;
    const balls = store.getBalls(match.id);
    if (isOverLocked(balls, innings, over, match.maxOvers)) {
      res.status(409).json({
        error: `Predictions for Innings ${innings} Over ${over} are locked because that over has already started or finished.`,
      });
      return;
    }

    if (store.getUserPredictionForOver(match.id, req.user!.id, innings, over)) {
      res.status(409).json({
        error: `You already submitted a prediction for Innings ${innings} Over ${over}.`,
      });
      return;
    }

    const prediction = store.createPrediction(
      match.id,
      req.user!.id,
      req.user!.name,
      innings,
      over,
      bucket as PredictionBucket
    );
    res.status(201).json({ prediction });
  });

  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const match = store.getMatchRecord(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const leaderboard = store.getLeaderboard(match.id);
    res.json({ matchId: match.id, leaderboard });
  });

  // ---------------- Fan Chat (Realtime + Rate Limit + AI Moderation) ----------------
  app.get('/api/matches/:id/chat', (req, res) => {
    const match = store.getMatchRecord(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    res.json({ messages: store.getChatMessages(match.id) });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    const match = store.getMatchRecord(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat message.' });
      return;
    }

    const rate = checkChatRateLimit(req.user!.id);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        error: `Rate limit reached (max 5 messages per 10 seconds). Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const moderation = await moderateChatMessage(parsed.data.text);
    if (!moderation.allowed) {
      res.status(422).json({
        error: moderation.reason || 'Message blocked by moderation.',
        moderated: true,
      });
      return;
    }

    const message = store.appendChatMessage(
      match.id,
      req.user!.id,
      req.user!.name,
      req.user!.role,
      parsed.data.text
    );
    wsHub.broadcast(match.id, {
      type: 'chat',
      matchId: match.id,
      message,
    });
    res.status(201).json({ message });
  });

  // ---------------- Ask the Match (Grounded AI Q&A) ----------------
  app.post('/api/matches/:id/ask', async (req, res) => {
    const match = store.getMatchRecord(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Question is required.' });
      return;
    }
    const balls = store.getBalls(match.id);
    const summary = store.buildMatchSummary(match);
    const facts = buildMatchFactSheet(summary, balls);
    const { answer, grounded } = await askTheMatch(parsed.data.question, facts);
    res.json({ answer, grounded, basedOnSeq: summary.lastSeq });
  });

  // ---------------- Admin Simulator Control Contract ----------------
  app.post('/api/matches/:id/simulate', requireAdmin, (req: AuthenticatedRequest, res) => {
    const match = store.getMatchRecord(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const parsed = simulateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid simulation command.' });
      return;
    }
    const action = parsed.data.action || 'ball';
    if (action === 'pause') {
      simulator.pause(match.id);
      res.json({ status: 'paused', match: store.buildMatchSummary(match) });
      return;
    }
    if (action === 'resume') {
      simulator.resume(match.id);
      res.json({ status: 'running', match: store.buildMatchSummary(match) });
      return;
    }
    if (action === 'reset') {
      const summary = simulator.reset(match.id);
      res.json({ status: 'reset', match: summary });
      return;
    }
    const ball = simulator.deliverBall(match.id, parsed.data.outcome as ForcedOutcome | undefined, true);
    if (!ball) {
      res.status(409).json({ error: 'Match cycle is finishing and resetting. Try again shortly.' });
      return;
    }
    res.status(201).json({ status: 'delivered', ball, match: store.buildMatchSummary(match) });
  });

  // API 404 fallback
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // ---------------- HTTP + WebSocket Server ----------------
  const server = http.createServer(app);
  wsHub.attach(server);

  // ---------------- Frontend Serving ----------------
  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Krikbuzz Live server listening on http://localhost:${PORT}`);
    simulator.startDemoLoop();
  });

  const shutdown = () => {
    simulator.stopAll();
    wsHub.close();
    store.flushSync();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
