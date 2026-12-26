export type UserRole = 'fan' | 'admin';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';

export type WicketType = 'caught' | 'bowled' | 'lbw' | 'run out' | 'stumped';

export interface BallEvent {
  id: string;
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  /** 1-indexed over number (e.g., 1 means 0.1 to 0.6) */
  over: number;
  /** 1..6 legal ball count within the over (or previous count for illegal balls) */
  ballInOver: number;
  /** Display notation such as "0.3" or "3.6" */
  displayOver: string;
  isLegal: boolean;
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatter: string | null;
  fielder: string | null;
  striker: string;
  nonStriker: string;
  bowler: string;
  label: string;
  commentary: string;
  aiCommentaryStatus: 'pending' | 'ready' | 'fallback';
  createdAt: string;
}

export interface TeamInfo {
  code: string;
  name: string;
  shortName: string;
  primaryColor: string;
  players: string[];
  bowlers: string[];
}

export interface MatchSummary {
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
  currentInnings: 1 | 2;
  lastSeq: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  simulatorRunning: boolean;
  simulatorIntervalMs: number;
  innings1Summary: InningsHighlight | null;
  innings2Summary: InningsHighlight | null;
  updatedAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
  order: number;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
}

export interface OverSummary {
  innings: 1 | 2;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  bowler: string;
  isComplete: boolean;
  balls: BallEvent[];
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  over: string;
  batter: string;
  dismissal: string;
}

export interface InningsScorecard {
  innings: 1 | 2;
  battingTeam: TeamInfo;
  bowlingTeam: TeamInfo;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  oversList: OverSummary[];
  currentOverBalls: BallEvent[];
  fallOfWickets: FallOfWicket[];
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
  isComplete: boolean;
}

export interface MatchScorecard {
  matchId: string;
  innings1: InningsScorecard;
  innings2: InningsScorecard;
  activeInnings: InningsScorecard;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  topScorer: { name: string; runs: number; balls: number; team: string } | null;
  bestBowler: { name: string; wickets: number; runs: number; overs: string; team: string } | null;
  resultText: string | null;
  currentPartnership: { runs: number; balls: number };
}

export interface InningsHighlight {
  innings: 1 | 2;
  teamName: string;
  scoreText: string;
  summary: string;
  highlights: string[];
  generatedAt: string;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  status: 'pending' | 'scored';
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  points: number;
  predictions: number;
  exactHits: number;
  closeHits: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  role: UserRole;
  text: string;
  createdAt: string;
}

export interface MatchFactSheet {
  matchTitle: string;
  venue: string;
  format: string;
  maxOvers: number;
  currentInnings: 1 | 2;
  status: string;
  score: string;
  overs: string;
  runRate: string;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: string | null;
  battingTeam: string;
  bowlingTeam: string;
  totalBallsRecorded: number;
  lastBall: string | null;
  innings1: {
    team: string;
    score: string;
    overs: string;
    runRate: string;
    extras: number;
    batters: Array<{ name: string; runs: number; balls: number; fours: number; sixes: number; sr: number; status: string }>;
    bowlers: Array<{ name: string; overs: string; runs: number; wickets: number; economy: number }>;
    fallOfWickets: FallOfWicket[];
  };
  innings2: {
    team: string;
    score: string;
    overs: string;
    runRate: string;
    extras: number;
    batters: Array<{ name: string; runs: number; balls: number; fours: number; sixes: number; sr: number; status: string }>;
    bowlers: Array<{ name: string; overs: string; runs: number; wickets: number; economy: number }>;
    fallOfWickets: FallOfWicket[];
  };
  topScorer: { name: string; runs: number; balls: number; team: string } | null;
  bestBowler: { name: string; wickets: number; runs: number; overs: string; team: string } | null;
  recentOvers: Array<{ innings: number; over: number; runs: number; wickets: number; bowler: string }>;
  resultText: string | null;
}

export type ServerWsMessage =
  | { type: 'welcome'; matchId: string; lastSeq: number; replayed: number; activeClients: number }
  | { type: 'replay_complete'; matchId: string; lastSeq: number; replayedCount: number }
  | { type: 'ball'; seq: number; matchId: string; ball: BallEvent; scorecard: MatchSummary; replayed?: boolean }
  | { type: 'commentary_update'; matchId: string; seq: number; commentary: string; status: 'ready' | 'fallback' }
  | { type: 'chat'; matchId: string; message: ChatMessage }
  | { type: 'leaderboard'; matchId: string; entries: LeaderboardEntry[]; scoredOver?: { innings: 1 | 2; over: number; runs: number; bucket: PredictionBucket } }
  | { type: 'innings_summary'; matchId: string; summary: InningsHighlight }
  | { type: 'match_reset'; matchId: string; cycle: number; scorecard: MatchSummary }
  | { type: 'presence'; matchId: string; activeClients: number };
