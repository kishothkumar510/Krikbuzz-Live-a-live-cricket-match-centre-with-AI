# Krikbuzz Live

**Live Demo:** [https://krikbuzz-live-1695.ai.studio](https://krikbuzz-live-1695.ai.studio)

A real-time, mobile-first cricket match centre with ball-by-ball WebSocket streaming, reconnect replay, over predictions and leaderboard, rate-limited moderated fan chat, and Gemini-powered commentary, grounded Q&A, and innings highlights.

## Features

- **Live Scoreboard & Ball-by-Ball Feed** — Always-live looping demo match (`demo`) driven every ~2.8 seconds with exact runs, wickets, overs (legal deliveries only), run rate, required run rate, batter/bowler stats, `This over` badges, Runs Per Over chart, and full scorecard.
- **Realtime WebSocket Hub (`/ws`)** — Pre-serialized room fan-out to all connected fans in under 1 second, heartbeat ping/pong pruning, backpressure protection, and ordered `?since=<seq>` reconnect replay before live delivery.
- **Auth & Roles (`fan` / `admin`)** — Salted `scrypt` password hashing, HMAC-signed Bearer tokens, server-enforced role checks, and one-time first-run admin setup when `ADMIN_PASSWORD` is unset.
- **Predictions & Live Leaderboard** — Predict next-over run buckets (`0-5`, `6-10`, `11+`), locked when the over starts, one pick per fan per over, auto-scored on over completion (`10` exact, `3` adjacent).
- **Fan Chat** — Real-time per-match chat with a sliding-window rate limit (5 messages per 10 seconds, HTTP `429`) and abuse moderation (HTTP `422`).
- **AI Match Intelligence (Server-Side)** — Non-blocking one-line commentary per ball, strictly grounded "Ask the match" Q&A with voice input, and 3-highlight innings summaries.
- **Bonus** — Browser wicket push notifications, PWA manifest & service worker for offline scorecard caching, and dark/light theme support.

## Project Structure

```text
├── server.ts                  # Express REST API, HTTP/WS server & Vite/static serving
├── server/
│   ├── ai.ts                  # Gemini Interactions API (commentary, moderation, Q&A, summaries)
│   ├── auth.ts                # scrypt hashing, Bearer token auth & RBAC middleware
│   ├── simulator.ts           # Always-live ball simulator with strike/bowler rotation
│   ├── store.ts               # Atomic JSON-backed persistent store (data/krikbuzz-store.json)
│   └── wsHub.ts               # WebSocket hub (/ws) with ordered ?since=<seq> replay
├── src/
│   ├── App.tsx                # Responsive match centre shell & state coordination
│   ├── components/            # Scoreboard, chart, feed, predictions, leaderboard, chat, Ask AI, scorecard, admin, auth
│   ├── hooks/useMatchSocket.ts# Auto-reconnecting WebSocket hook with since=<seq> catch-up
│   ├── shared/
│   │   ├── cricket.ts         # Pure scorecard math, prediction scoring & idempotent merge logic
│   │   ├── cricket.test.ts    # Node unit tests for core cricket rules
│   │   └── types.ts           # Shared TypeScript interfaces
│   └── utils/api.ts           # Typed REST API client
└── public/
    ├── manifest.webmanifest   # PWA manifest
    └── sw.js                  # Service worker for offline scorecard caching
```

## Quick Start

### Prerequisites
- Node.js 22+
- npm

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional (recommended) | Server-side Gemini API key for live AI commentary, moderation, Q&A, and innings summaries. Safe deterministic fallbacks are used if unset or timed out. |
| `PORT` | Optional | HTTP & WebSocket port (defaults to `3000`). |
| `APP_URL` | Optional | Public URL of the deployed app. |
| `ADMIN_PASSWORD` | Optional | Password for `admin@krikbuzz.live`. If omitted, use the one-time **Claim admin** tab in the Sign in dialog. |
| `REDIS_URL` | Optional | Reserved for horizontal WebSocket pub/sub scaling across multiple instances. |

### 3. Run in development
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Build & run in production
```bash
npm run build
NODE_ENV=production npm start
```

### 5. Tests & checks
```bash
npm test      # Unit tests for overs, run rate, scorecard math, locking, scoring & leaderboard
npm run lint  # TypeScript type check (tsc --noEmit)
```

## API & WebSocket Contract

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check → `{ "status": "ok", ... }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (creates `fan` role) |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET` | `/api/auth/me` | Bearer | Returns the authenticated user profile |
| `GET` | `/api/auth/admin-status` | Public | Checks whether an admin account is configured |
| `POST` | `/api/auth/claim-admin` | Public (one-time) | Creates the initial admin account when unconfigured |
| `GET` | `/api/matches` | Public | Lists available matches including `demo` |
| `GET` | `/api/matches/:id` | Public | Full match summary, scorecard & live client count |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | All deliveries strictly after `seq` |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where `bucket` is `0-5`, `6-10`, or `11+` |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | Current user's predictions for the match |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked fan prediction leaderboard |
| `GET` | `/api/matches/:id/chat` | Public | Recent chat messages for the match |
| `POST` | `/api/matches/:id/chat` | Bearer | `{ text }` — rate-limited (5 / 10s → `429`), moderated (`422`) |
| `POST` | `/api/matches/:id/ask` | Public | `{ question }` → `{ answer, grounded, basedOnSeq }` |
| `POST` | `/api/matches/:id/simulate` | Admin only | Trigger a ball, optional forced outcome, pause, resume, or reset |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Replays missed balls strictly in order, then streams live `{ type: "ball", seq, ... }` events |

## Architecture Walkthrough Notes

- **How a reconnecting fan gets missed balls without gaps or duplicates:** The client tracks `lastSeq` and reconnects to `/ws?matchId=<id>&since=<lastSeq>`. On connection, the server gathers every ball with `ball.seq > since` sorted ascending, sends `welcome`, synchronously flushes every missed ball with `replayed: true`, sends `replay_complete`, and only then adds the socket to the live broadcast room. On the client, `mergeBallIdempotently` deduplicates by `(cycle, seq)`.
- **How AI is prevented from inventing stats:** `buildMatchFactSheet` computes an exact JSON snapshot strictly from stored deliveries. `askTheMatch` instructs the model to answer solely from that JSON and refuse anything missing (weather, career totals, future winners), returning `basedOnSeq` provenance. Commentary runs asynchronously after the WebSocket broadcast so it never blocks the live feed.
- **What breaks first at 100,000 concurrent fans:** First, a single Node process hits OS file-descriptor, memory, and per-event-loop fan-out limits when pushing JSON to 100k sockets simultaneously, and the local JSON file store becomes a write bottleneck. Scaling out requires Redis pub/sub (or a managed fan-out layer) across horizontally scaled WebSocket nodes, PostgreSQL/MongoDB with indexed ball queries and read replicas, and edge/CDN caching for `GET /api/matches` and static scorecard snapshots.

## Deployment (Cloud Run)

The server runs natively on Node 22+ with explicit `.ts` imports and lazy-loads Vite only in `development` mode, binding immediately to `0.0.0.0:${PORT || 3000}`:

1. Run `npm run build` during the image build step to generate `dist/`.
2. Start the container with `NODE_ENV=production npm start` (runs `node server.ts`).
3. Configure `GEMINI_API_KEY` and `ADMIN_PASSWORD` as server environment secrets.
