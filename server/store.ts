import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  BallEvent,
  ChatMessage,
  InningsHighlight,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
  TeamInfo,
} from '../src/shared/types.ts';
import { computeLeaderboard, computeMatchScorecard } from '../src/shared/cricket.ts';
import { hashPassword } from './auth.ts';
import type { StoredUser } from './auth.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'krikbuzz-store.json');

export interface MatchRecord {
  id: string;
  title: string;
  series: string;
  venue: string;
  format: 'T20' | 'T10';
  maxOvers: number;
  status: 'live' | 'upcoming' | 'completed';
  cycle: number;
  teamA: TeamInfo;
  teamB: TeamInfo;
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
  innings1Summary: InningsHighlight | null;
  innings2Summary: InningsHighlight | null;
  updatedAt: string;
}

interface PersistedData {
  users: StoredUser[];
  matches: MatchRecord[];
  ballsByMatch: Record<string, BallEvent[]>;
  predictionsByMatch: Record<string, PredictionRecord[]>;
  chatByMatch: Record<string, ChatMessage[]>;
}

const INDIA_XI: TeamInfo = {
  code: 'IND',
  name: 'India XI',
  shortName: 'IND',
  primaryColor: '#2563EB',
  players: [
    'R. Sharma',
    'S. Gill',
    'V. Kohli',
    'S. Yadav',
    'H. Pandya',
    'R. Pant',
    'R. Jadeja',
    'A. Patel',
    'K. Yadav',
    'J. Bumrah',
    'M. Siraj',
  ],
  bowlers: ['J. Bumrah', 'M. Siraj', 'H. Pandya', 'K. Yadav', 'A. Patel', 'R. Jadeja'],
};

const AUSTRALIA_XI: TeamInfo = {
  code: 'AUS',
  name: 'Australia XI',
  shortName: 'AUS',
  primaryColor: '#F5B731',
  players: [
    'T. Head',
    'M. Marsh',
    'S. Smith',
    'G. Maxwell',
    'M. Stoinis',
    'T. David',
    'J. Inglis',
    'P. Cummins',
    'M. Starc',
    'A. Zampa',
    'J. Hazlewood',
  ],
  bowlers: ['P. Cummins', 'M. Starc', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell', 'M. Stoinis'],
};

const ENGLAND_XI: TeamInfo = {
  code: 'ENG',
  name: 'England XI',
  shortName: 'ENG',
  primaryColor: '#E5484D',
  players: ['P. Salt', 'J. Buttler', 'W. Jacks', 'H. Brook', 'L. Livingstone', 'S. Curran', 'M. Ali', 'J. Archer', 'A. Rashid', 'M. Wood', 'R. Topley'],
  bowlers: ['J. Archer', 'M. Wood', 'S. Curran', 'A. Rashid', 'R. Topley'],
};

const MUMBAI_XI: TeamInfo = {
  code: 'MI',
  name: 'Mumbai Blues',
  shortName: 'MI',
  primaryColor: '#1D4ED8',
  players: ['R. Sharma', 'I. Kishan', 'S. Yadav', 'T. Varma', 'H. Pandya', 'T. David', 'N. Wadhera', 'G. Coetzee', 'J. Bumrah', 'P. Chawla', 'M. Madhwal'],
  bowlers: ['J. Bumrah', 'G. Coetzee', 'H. Pandya', 'P. Chawla', 'M. Madhwal'],
};

const CHENNAI_XI: TeamInfo = {
  code: 'CSK',
  name: 'Chennai Kings',
  shortName: 'CSK',
  primaryColor: '#F5B731',
  players: ['R. Gaikwad', 'R. Ravindra', 'A. Rahane', 'S. Dube', 'D. Mitchell', 'R. Jadeja', 'MS Dhoni', 'S. Thakur', 'D. Chahar', 'M. Pathirana', 'M. Theekshana'],
  bowlers: ['D. Chahar', 'M. Pathirana', 'R. Jadeja', 'S. Thakur', 'M. Theekshana'],
};

function createInitialData(): PersistedData {
  const now = new Date().toISOString();
  const demoMatch: MatchRecord = {
    id: 'demo',
    title: 'India XI vs Australia XI',
    series: 'Champions Super Over Series · Final',
    venue: 'Wankhede Stadium, Mumbai',
    format: 'T10',
    maxOvers: 6,
    status: 'live',
    cycle: 1,
    teamA: INDIA_XI,
    teamB: AUSTRALIA_XI,
    simulatorRunning: true,
    simulatorIntervalMs: 2800,
    innings1Summary: null,
    innings2Summary: null,
    updatedAt: now,
  };

  const upcoming1: MatchRecord = {
    id: 'ind-eng',
    title: 'India XI vs England XI',
    series: 'Bilateral T20 Series · Match 3',
    venue: 'Eden Gardens, Kolkata',
    format: 'T20',
    maxOvers: 20,
    status: 'upcoming',
    cycle: 1,
    teamA: INDIA_XI,
    teamB: ENGLAND_XI,
    simulatorRunning: false,
    simulatorIntervalMs: 3000,
    innings1Summary: null,
    innings2Summary: null,
    updatedAt: now,
  };

  const upcoming2: MatchRecord = {
    id: 'mi-csk',
    title: 'Mumbai Blues vs Chennai Kings',
    series: 'League El Clasico · Qualifier 1',
    venue: 'M. A. Chidambaram Stadium, Chennai',
    format: 'T20',
    maxOvers: 20,
    status: 'upcoming',
    cycle: 1,
    teamA: MUMBAI_XI,
    teamB: CHENNAI_XI,
    simulatorRunning: false,
    simulatorIntervalMs: 3000,
    innings1Summary: null,
    innings2Summary: null,
    updatedAt: now,
  };

  // Seed sample fans (non-loginable display rows if no password needed, or standard scrypt hash from random salt)
  const seedFanPass = () => hashPassword(crypto.randomBytes(24).toString('hex'));
  const seededUsers: StoredUser[] = [
    {
      id: 'fan-rohan',
      email: 'rohan.verma@fans.krikbuzz.live',
      name: 'Rohan V.',
      role: 'fan',
      passwordHash: seedFanPass(),
      createdAt: now,
    },
    {
      id: 'fan-ananya',
      email: 'ananya.rao@fans.krikbuzz.live',
      name: 'Ananya R.',
      role: 'fan',
      passwordHash: seedFanPass(),
      createdAt: now,
    },
    {
      id: 'fan-kabir',
      email: 'kabir.m@fans.krikbuzz.live',
      name: 'Kabir M.',
      role: 'fan',
      passwordHash: seedFanPass(),
      createdAt: now,
    },
  ];

  // Opening chat welcome messages
  const seededChat: ChatMessage[] = [
    {
      id: 'chat-welcome-1',
      matchId: 'demo',
      userId: 'fan-rohan',
      userName: 'Rohan V.',
      role: 'fan',
      text: 'Electric atmosphere at Wankhede tonight! Calling 11+ in the powerplay overs.',
      createdAt: new Date(Date.now() - 45000).toISOString(),
    },
    {
      id: 'chat-welcome-2',
      matchId: 'demo',
      userId: 'fan-ananya',
      userName: 'Ananya R.',
      role: 'fan',
      text: 'Cummins hitting hard lengths early. Going 6-10 for the next over.',
      createdAt: new Date(Date.now() - 22000).toISOString(),
    },
  ];

  return {
    users: seededUsers,
    matches: [demoMatch, upcoming1, upcoming2],
    ballsByMatch: {
      demo: [],
      'ind-eng': [],
      'mi-csk': [],
    },
    predictionsByMatch: {
      demo: [],
      'ind-eng': [],
      'mi-csk': [],
    },
    chatByMatch: {
      demo: seededChat,
      'ind-eng': [],
      'mi-csk': [],
    },
  };
}

class PersistentStore {
  private data: PersistedData;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.data = this.load();
    this.syncEnvAdminAccount();
  }

  private load(): PersistedData {
    try {
      if (!fs.existsSync(STORE_PATH)) {
        const fresh = createInitialData();
        this.writeAtomic(fresh);
        return fresh;
      }
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedData;
      if (!parsed.matches || !Array.isArray(parsed.matches) || !parsed.users) {
        const fresh = createInitialData();
        this.writeAtomic(fresh);
        return fresh;
      }
      return parsed;
    } catch {
      const fresh = createInitialData();
      this.writeAtomic(fresh);
      return fresh;
    }
  }

  private syncEnvAdminAccount() {
    const envAdminPassword = process.env.ADMIN_PASSWORD?.trim();
    if (!envAdminPassword) return;
    const adminEmail = 'admin@krikbuzz.live';
    const existing = this.data.users.find((u) => u.email.toLowerCase() === adminEmail);
    if (existing) {
      existing.role = 'admin';
      existing.passwordHash = hashPassword(envAdminPassword);
    } else {
      this.data.users.push({
        id: 'admin-env',
        email: adminEmail,
        name: 'Match Admin',
        role: 'admin',
        passwordHash: hashPassword(envAdminPassword),
        createdAt: new Date().toISOString(),
      });
    }
    this.scheduleSave();
  }

  private writeAtomic(data: PersistedData) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  }

  private scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        this.writeAtomic(this.data);
      } catch (err) {
        console.error('Failed to persist store:', err);
      }
    }, 150);
  }

  flushSync() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writeAtomic(this.data);
  }

  // --- Users & Admin ---
  getUserById(id: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  getUserByEmail(email: string): StoredUser | undefined {
    const norm = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === norm);
  }

  hasAdmin(): boolean {
    if (process.env.ADMIN_PASSWORD?.trim()) return true;
    return this.data.users.some((u) => u.role === 'admin');
  }

  createUser(email: string, name: string, passwordHash: string, role: 'fan' | 'admin' = 'fan'): StoredUser {
    const user: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 10)}`,
      email: email.trim().toLowerCase(),
      name: name.trim(),
      role,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    this.scheduleSave();
    return user;
  }

  // --- Matches ---
  listMatchRecords(): MatchRecord[] {
    return this.data.matches;
  }

  getMatchRecord(id: string): MatchRecord | undefined {
    return this.data.matches.find((m) => m.id === id);
  }

  buildMatchSummary(match: MatchRecord): MatchSummary {
    const balls = this.getBalls(match.id);
    const card = computeMatchScorecard(match, balls);
    const active = card.activeInnings;
    const lastSeq = balls.length > 0 ? balls[balls.length - 1].seq : 0;
    return {
      id: match.id,
      title: match.title,
      series: match.series,
      venue: match.venue,
      format: match.format,
      maxOvers: match.maxOvers,
      status: match.status,
      cycle: match.cycle,
      teamA: match.teamA,
      teamB: match.teamB,
      currentInnings: active.innings,
      lastSeq,
      runs: active.runs,
      wickets: active.wickets,
      legalBalls: active.legalBalls,
      overs: active.overs,
      runRate: active.runRate,
      target: card.target,
      requiredRunRate: card.requiredRunRate,
      simulatorRunning: match.simulatorRunning,
      simulatorIntervalMs: match.simulatorIntervalMs,
      innings1Summary: match.innings1Summary,
      innings2Summary: match.innings2Summary,
      updatedAt: match.updatedAt,
    };
  }

  setSimulatorRunning(matchId: string, running: boolean) {
    const m = this.getMatchRecord(matchId);
    if (!m) return;
    m.simulatorRunning = running;
    m.updatedAt = new Date().toISOString();
    this.scheduleSave();
  }

  setInningsSummary(matchId: string, summary: InningsHighlight) {
    const m = this.getMatchRecord(matchId);
    if (!m) return;
    if (summary.innings === 1) m.innings1Summary = summary;
    else m.innings2Summary = summary;
    m.updatedAt = new Date().toISOString();
    this.scheduleSave();
  }

  resetMatchCycle(matchId: string): MatchRecord | undefined {
    const m = this.getMatchRecord(matchId);
    if (!m) return undefined;
    m.cycle += 1;
    m.status = 'live';
    m.innings1Summary = null;
    m.innings2Summary = null;
    m.updatedAt = new Date().toISOString();
    this.data.ballsByMatch[matchId] = [];
    // Clear cycle-specific predictions? Keep scored leaderboard history across cycles? Better: archive scored predictions by removing only pending ones so leaderboard persists and feels rewarding, OR reset pending for the new cycle. Let's mark old predictions as scored-archived by deleting only pending predictions for the reset cycle so users can predict fresh overs!
    const existingPreds = this.data.predictionsByMatch[matchId] ?? [];
    this.data.predictionsByMatch[matchId] = existingPreds.filter((p) => p.status === 'scored');
    this.scheduleSave();
    return m;
  }

  // --- Balls ---
  getBalls(matchId: string): BallEvent[] {
    return this.data.ballsByMatch[matchId] ?? [];
  }

  getBallsSince(matchId: string, sinceSeq: number): BallEvent[] {
    const all = this.getBalls(matchId);
    return all.filter((b) => b.seq > sinceSeq).sort((a, b) => a.seq - b.seq);
  }

  appendBall(ball: BallEvent): void {
    if (!this.data.ballsByMatch[ball.matchId]) {
      this.data.ballsByMatch[ball.matchId] = [];
    }
    this.data.ballsByMatch[ball.matchId].push(ball);
    const m = this.getMatchRecord(ball.matchId);
    if (m) {
      m.updatedAt = ball.createdAt;
      if (m.status === 'upcoming') m.status = 'live';
    }
    this.scheduleSave();
  }

  updateBallCommentary(matchId: string, seq: number, commentary: string, status: 'ready' | 'fallback'): BallEvent | undefined {
    const balls = this.data.ballsByMatch[matchId];
    if (!balls) return undefined;
    const ball = balls.find((b) => b.seq === seq);
    if (!ball) return undefined;
    ball.commentary = commentary;
    ball.aiCommentaryStatus = status;
    this.scheduleSave();
    return ball;
  }

  // --- Predictions & Leaderboard ---
  getPredictions(matchId: string): PredictionRecord[] {
    return this.data.predictionsByMatch[matchId] ?? [];
  }

  getUserPredictionForOver(matchId: string, userId: string, innings: 1 | 2, over: number): PredictionRecord | undefined {
    return this.getPredictions(matchId).find(
      (p) => p.userId === userId && p.innings === innings && p.over === over && p.status === 'pending'
    );
  }

  hasUserPredictionForOver(matchId: string, userId: string, innings: 1 | 2, over: number, cycleStartAt?: string): boolean {
    return this.getPredictions(matchId).some((p) => {
      if (p.userId !== userId || p.innings !== innings || p.over !== over) return false;
      if (p.status === 'pending') return true;
      if (cycleStartAt && p.createdAt >= cycleStartAt) return true;
      return false;
    });
  }

  createPrediction(
    matchId: string,
    userId: string,
    userName: string,
    innings: 1 | 2,
    over: number,
    bucket: PredictionBucket
  ): PredictionRecord {
    if (!this.data.predictionsByMatch[matchId]) {
      this.data.predictionsByMatch[matchId] = [];
    }
    const pred: PredictionRecord = {
      id: `pred-${crypto.randomUUID().slice(0, 10)}`,
      matchId,
      userId,
      userName,
      innings,
      over,
      bucket,
      actualRuns: null,
      actualBucket: null,
      points: null,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.data.predictionsByMatch[matchId].push(pred);
    this.scheduleSave();
    return pred;
  }

  saveScoredPrediction(pred: PredictionRecord) {
    this.scheduleSave();
    return pred;
  }

  seedBotPredictionIfNeeded(matchId: string, innings: 1 | 2, over: number, actualRuns: number, actualBucket: PredictionBucket) {
    // Only seed realistic fan competition on demo match so leaderboard feels alive
    if (matchId !== 'demo') return;
    const preds = this.data.predictionsByMatch[matchId] ?? [];
    const bots = [
      { id: 'fan-rohan', name: 'Rohan V.' },
      { id: 'fan-ananya', name: 'Ananya R.' },
      { id: 'fan-kabir', name: 'Kabir M.' },
    ];
    const buckets: PredictionBucket[] = ['0-5', '6-10', '11+'];
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      const already = preds.some((p) => p.userId === bot.id && p.innings === innings && p.over === over && p.status === 'pending');
      if (already) continue;
      // deterministic-looking varied picks
      const idx = (over + i + actualRuns) % 3;
      const pick = buckets[idx];
      const diff = Math.abs(buckets.indexOf(pick) - buckets.indexOf(actualBucket));
      const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
      preds.push({
        id: `pred-bot-${bot.id}-${innings}-${over}-${Date.now().toString(36).slice(-4)}`,
        matchId,
        userId: bot.id,
        userName: bot.name,
        innings,
        over,
        bucket: pick,
        actualRuns,
        actualBucket,
        points,
        status: 'scored',
        createdAt: new Date().toISOString(),
      });
    }
    this.data.predictionsByMatch[matchId] = preds.slice(-240);
    this.scheduleSave();
  }

  getLeaderboard(matchId: string): LeaderboardEntry[] {
    return computeLeaderboard(this.getPredictions(matchId));
  }

  // --- Chat ---
  getChatMessages(matchId: string, limit = 80): ChatMessage[] {
    const msgs = this.data.chatByMatch[matchId] ?? [];
    return msgs.slice(-limit);
  }

  appendChatMessage(matchId: string, userId: string, userName: string, role: 'fan' | 'admin', text: string): ChatMessage {
    if (!this.data.chatByMatch[matchId]) {
      this.data.chatByMatch[matchId] = [];
    }
    const msg: ChatMessage = {
      id: `chat-${crypto.randomUUID().slice(0, 10)}`,
      matchId,
      userId,
      userName,
      role,
      text: text.trim(),
      createdAt: new Date().toISOString(),
    };
    this.data.chatByMatch[matchId].push(msg);
    if (this.data.chatByMatch[matchId].length > 200) {
      this.data.chatByMatch[matchId] = this.data.chatByMatch[matchId].slice(-200);
    }
    this.scheduleSave();
    return msg;
  }
}

export const store = new PersistentStore();
