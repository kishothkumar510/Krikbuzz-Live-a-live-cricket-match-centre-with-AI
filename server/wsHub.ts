import type http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import type { BallEvent, ServerWsMessage } from '../src/shared/types.ts';
import { store } from './store.ts';

interface LiveSocket extends WebSocket {
  isAlive?: boolean;
}

const HEARTBEAT_INTERVAL_MS = 30_000;
const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure cap per socket

function parseSinceParam(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

class WsHub {
  private wss: WebSocketServer | null = null;
  private rooms = new Map<string, Set<LiveSocket>>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  attach(server: http.Server) {
    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      perMessageDeflate: false, // Keep fan-out CPU/latency minimal (<10ms across 50+ clients)
    });

    // Periodically terminate zombie sockets so rooms stay lean and broadcasts stay fast
    this.heartbeatTimer = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients as Set<LiveSocket>) {
        if (client.isAlive === false) {
          client.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.readyState === WebSocket.OPEN) {
          client.ping();
        }
      }
    }, HEARTBEAT_INTERVAL_MS);

    this.wss.on('connection', (ws: LiveSocket, req) => {
      ws.isAlive = true;
      ws.on('pong', () => {
        ws.isAlive = true;
      });

      let room: Set<LiveSocket> | undefined;
      let matchId = 'demo';

      const removeClient = () => {
        if (!room) return;
        room.delete(ws);
        if (room.size === 0) {
          this.rooms.delete(matchId);
        } else {
          this.broadcast(matchId, {
            type: 'presence',
            matchId,
            activeClients: room.size,
          });
        }
        room = undefined;
      };

      try {
        const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost:3000'}`);
        matchId = (url.searchParams.get('matchId') || 'demo').trim() || 'demo';
        const sinceSeq = parseSinceParam(url.searchParams.get('since'));

        room = this.rooms.get(matchId);
        if (!room) {
          room = new Set<LiveSocket>();
          this.rooms.set(matchId, room);
        }

        const matchRecord = store.getMatchRecord(matchId);
        const allBalls = store.getBalls(matchId);
        const lastSeq = allBalls.length > 0 ? allBalls[allBalls.length - 1].seq : 0;

        // Gather every missed delivery strictly after `sinceSeq` in ascending sequence order
        const missedBalls: BallEvent[] =
          sinceSeq !== null
            ? allBalls.filter((b) => b.seq > sinceSeq).sort((a, b) => a.seq - b.seq)
            : [];

        // Handshake precedes replay and live subscription
        this.sendJson(ws, {
          type: 'welcome',
          matchId,
          lastSeq,
          replayed: missedBalls.length,
          activeClients: room.size + 1,
        });

        // Replay all missed balls synchronously BEFORE joining the live room
        // so Node's single-threaded loop guarantees strict ordering with zero gaps or interleaving
        if (matchRecord && missedBalls.length > 0) {
          const summary = store.buildMatchSummary(matchRecord);
          for (const ball of missedBalls) {
            this.sendJson(ws, {
              type: 'ball',
              seq: ball.seq,
              matchId,
              ball,
              scorecard: summary,
              replayed: true,
            });
          }
        }

        if (sinceSeq !== null) {
          this.sendJson(ws, {
            type: 'replay_complete',
            matchId,
            lastSeq,
            replayedCount: missedBalls.length,
          });
        }

        // Subscribe to real-time fan-out only after replay flush completes
        room.add(ws);
        this.broadcast(matchId, {
          type: 'presence',
          matchId,
          activeClients: room.size,
        });

        ws.on('message', (raw) => {
          ws.isAlive = true;
          try {
            const msg = JSON.parse(String(raw)) as { type?: string; since?: number };
            if (msg.type === 'ping') {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
              }
            } else if (
              msg.type === 'sync' &&
              typeof msg.since === 'number' &&
              Number.isSafeInteger(msg.since) &&
              msg.since >= 0 &&
              matchRecord
            ) {
              const replay = store.getBallsSince(matchId, msg.since);
              const summary = store.buildMatchSummary(matchRecord);
              for (const ball of replay) {
                this.sendJson(ws, {
                  type: 'ball',
                  seq: ball.seq,
                  matchId,
                  ball,
                  scorecard: summary,
                  replayed: true,
                });
              }
              this.sendJson(ws, {
                type: 'replay_complete',
                matchId,
                lastSeq: store.getBalls(matchId).at(-1)?.seq ?? 0,
                replayedCount: replay.length,
              });
            }
          } catch {
            // ignore malformed client frames
          }
        });

        ws.on('close', removeClient);
        ws.on('error', removeClient);
      } catch (err) {
        console.error('[WS] connection error:', err);
        removeClient();
        ws.close();
      }
    });
  }

  private sendJson(ws: WebSocket, payload: ServerWsMessage) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BUFFERED_BYTES) {
      ws.send(JSON.stringify(payload));
    }
  }

  broadcast(matchId: string, payload: ServerWsMessage) {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;
    const serialized = JSON.stringify(payload);
    for (const client of room) {
      if (client.readyState !== WebSocket.OPEN) {
        room.delete(client);
        continue;
      }
      if (client.bufferedAmount > MAX_BUFFERED_BYTES) {
        // Drop stalled consumer so it never delays fan-out to healthy clients
        client.terminate();
        room.delete(client);
        continue;
      }
      client.send(serialized);
    }
    if (room.size === 0) {
      this.rooms.delete(matchId);
    }
  }

  getClientCount(matchId: string): number {
    return this.rooms.get(matchId)?.size ?? 0;
  }

  close() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.wss?.close();
  }
}

export const wsHub = new WsHub();
