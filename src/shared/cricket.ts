import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  FallOfWicket,
  InningsScorecard,
  LeaderboardEntry,
  MatchFactSheet,
  MatchScorecard,
  MatchSummary,
  OverSummary,
  PredictionBucket,
  PredictionRecord,
  TeamInfo,
} from './types.ts';

export const PREDICTION_BUCKETS: readonly PredictionBucket[] = ['0-5', '6-10', '11+'] as const;

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completedOvers}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(1));
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  points: number;
  actualBucket: PredictionBucket;
} {
  const actualBucket = bucketForRuns(actualRuns);
  const pIdx = PREDICTION_BUCKETS.indexOf(predicted);
  const aIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (pIdx === -1 || aIdx === -1) {
    return { points: 0, actualBucket };
  }
  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return { points: 10, actualBucket };
  if (diff === 1) return { points: 3, actualBucket };
  return { points: 0, actualBucket };
}

export function isOverLocked(
  balls: BallEvent[],
  innings: 1 | 2,
  over: number,
  maxOvers: number
): boolean {
  if (over < 1 || over > maxOvers) return true;
  for (const ball of balls) {
    if (ball.innings > innings) return true;
    if (ball.innings === innings && ball.over >= over) return true;
  }
  return false;
}

export function getNextPredictableOver(
  scorecard: MatchScorecard,
  maxOvers: number
): { innings: 1 | 2; over: number; label: string; isOpen: boolean } {
  const active = scorecard.activeInnings;
  if (active.isComplete && active.innings === 1) {
    return {
      innings: 2,
      over: 1,
      label: 'Innings 2 · Over 1',
      isOpen: true,
    };
  }
  if (active.isComplete && active.innings === 2) {
    return {
      innings: 2,
      over: maxOvers,
      label: 'Match Complete',
      isOpen: false,
    };
  }
  const currentOverStarted = Math.floor(active.legalBalls / 6) + 1;
  const nextOver = Math.min(maxOvers + 1, currentOverStarted + 1);
  // Special case: zero balls bowled in innings 1 -> Over 1 is open
  if (active.legalBalls === 0 && active.currentOverBalls.length === 0) {
    return {
      innings: active.innings,
      over: 1,
      label: `Innings ${active.innings} · Over 1`,
      isOpen: true,
    };
  }
  if (nextOver > maxOvers) {
    return {
      innings: active.innings === 1 ? 2 : 2,
      over: active.innings === 1 ? 1 : maxOvers,
      label: active.innings === 1 ? 'Innings 2 · Over 1' : 'Final Over In Play',
      isOpen: active.innings === 1,
    };
  }
  return {
    innings: active.innings,
    over: nextOver,
    label: `Innings ${active.innings} · Over ${nextOver}`,
    isOpen: true,
  };
}

export function getCompletedOverRuns(
  balls: BallEvent[],
  innings: 1 | 2,
  over: number,
  maxOvers: number
): { isComplete: boolean; runs: number; wickets: number } {
  const overBalls = balls.filter((b) => b.innings === innings && b.over === over);
  const legalCount = overBalls.filter((b) => b.isLegal).length;
  const runs = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const wickets = overBalls.filter((b) => b.isWicket).length;

  const inningsBalls = balls.filter((b) => b.innings === innings);
  const totalInningsWickets = inningsBalls.filter((b) => b.isWicket).length;
  const movedToNextInnings = innings === 1 && balls.some((b) => b.innings === 2);
  const inningsEndedEarly = totalInningsWickets >= 10 || movedToNextInnings;

  const isComplete = legalCount >= 6 || (overBalls.length > 0 && inningsEndedEarly && over <= maxOvers);
  return { isComplete, runs, wickets };
}

function buildInningsScorecard(
  innings: 1 | 2,
  battingTeam: TeamInfo,
  bowlingTeam: TeamInfo,
  allBalls: BallEvent[],
  maxOvers: number,
  target: number | null
): InningsScorecard {
  const balls = allBalls.filter((b) => b.innings === innings);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, { name: string; legalBalls: number; runs: number; wickets: number; overRuns: Map<number, number>; overLegal: Map<number, number> }>();
  const oversMap = new Map<number, OverSummary>();
  const fallOfWickets: FallOfWicket[] = [];

  let nextBatterOrder = 1;
  const ensureBatter = (name: string): BatterStats => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
        order: nextBatterOrder++,
      };
      batterMap.set(name, entry);
    }
    return entry;
  };

  const ensureBowler = (name: string) => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = {
        name,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        overRuns: new Map(),
        overLegal: new Map(),
      };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  for (const ball of balls) {
    runs += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
    }

    if (ball.extraType === 'wide') {
      extras.wides += ball.extraRuns;
      extras.total += ball.extraRuns;
    } else if (ball.extraType === 'noball') {
      extras.noBalls += ball.extraRuns;
      extras.total += ball.extraRuns;
    } else if (ball.extraType === 'bye') {
      extras.byes += ball.extraRuns;
      extras.total += ball.extraRuns;
    } else if (ball.extraType === 'legbye') {
      extras.legByes += ball.extraRuns;
      extras.total += ball.extraRuns;
    }

    const strikerStats = ensureBatter(ball.striker);
    ensureBatter(ball.nonStriker);
    if (ball.extraType !== 'wide') {
      strikerStats.balls += 1;
    }
    strikerStats.runs += ball.batterRuns;
    if (ball.batterRuns === 4) strikerStats.fours += 1;
    if (ball.batterRuns === 6) strikerStats.sixes += 1;
    strikerStats.strikeRate = calculateStrikeRate(strikerStats.runs, strikerStats.balls);

    const bowlerEntry = ensureBowler(ball.bowler);
    if (ball.isLegal) {
      bowlerEntry.legalBalls += 1;
      bowlerEntry.overLegal.set(ball.over, (bowlerEntry.overLegal.get(ball.over) ?? 0) + 1);
    }
    const bowlerChargedRuns =
      ball.extraType === 'bye' || ball.extraType === 'legbye' ? 0 : ball.totalRuns;
    bowlerEntry.runs += bowlerChargedRuns;
    bowlerEntry.overRuns.set(ball.over, (bowlerEntry.overRuns.get(ball.over) ?? 0) + bowlerChargedRuns);

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter ?? ball.striker;
      const outBatter = ensureBatter(outName);
      outBatter.isOut = true;
      const wt = ball.wicketType ?? 'out';
      if (wt === 'caught') {
        outBatter.dismissal = `c ${ball.fielder ?? 'sub'} b ${ball.bowler}`;
      } else if (wt === 'bowled') {
        outBatter.dismissal = `b ${ball.bowler}`;
      } else if (wt === 'lbw') {
        outBatter.dismissal = `lbw b ${ball.bowler}`;
      } else if (wt === 'stumped') {
        outBatter.dismissal = `st ${ball.fielder ?? 'wk'} b ${ball.bowler}`;
      } else {
        outBatter.dismissal = `run out (${ball.fielder ?? 'fielder'})`;
      }
      if (wt !== 'run out') {
        bowlerEntry.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        over: ball.displayOver,
        batter: outName,
        dismissal: outBatter.dismissal,
      });
    }

    let overSummary = oversMap.get(ball.over);
    if (!overSummary) {
      overSummary = {
        innings,
        over: ball.over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        bowler: ball.bowler,
        isComplete: false,
        balls: [],
      };
      oversMap.set(ball.over, overSummary);
    }
    overSummary.runs += ball.totalRuns;
    if (ball.isWicket) overSummary.wickets += 1;
    if (ball.isLegal) overSummary.legalBalls += 1;
    overSummary.bowler = ball.bowler;
    overSummary.balls.push(ball);
    overSummary.isComplete = overSummary.legalBalls >= 6;
  }

  const batters = Array.from(batterMap.values()).sort((a, b) => a.order - b.order);
  const bowlers: BowlerStats[] = Array.from(bowlerMap.values()).map((entry) => {
    let maidens = 0;
    for (const [ov, lCount] of entry.overLegal.entries()) {
      if (lCount >= 6 && (entry.overRuns.get(ov) ?? 0) === 0) {
        maidens += 1;
      }
    }
    return {
      name: entry.name,
      legalBalls: entry.legalBalls,
      overs: formatOvers(entry.legalBalls),
      maidens,
      runs: entry.runs,
      wickets: entry.wickets,
      economy: calculateRunRate(entry.runs, entry.legalBalls),
    };
  });

  const oversList = Array.from(oversMap.values()).sort((a, b) => a.over - b.over);
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const activeOverNumber = Math.floor(legalBalls / 6) + 1;
  const currentOverBalls = balls.filter((b) => b.over === activeOverNumber);
  const isComplete =
    wickets >= 10 ||
    legalBalls >= maxOvers * 6 ||
    (innings === 2 && target !== null && runs >= target) ||
    (innings === 1 && allBalls.some((b) => b.innings === 2));

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    extras,
    batters,
    bowlers,
    oversList,
    currentOverBalls: currentOverBalls.length > 0 ? currentOverBalls : oversList[oversList.length - 1]?.balls ?? [],
    fallOfWickets,
    striker: lastBall ? lastBall.striker : battingTeam.players[0] ?? null,
    nonStriker: lastBall ? lastBall.nonStriker : battingTeam.players[1] ?? null,
    currentBowler: lastBall ? lastBall.bowler : bowlingTeam.bowlers[0] ?? null,
    isComplete,
  };
}

export function computeMatchScorecard(
  match: Pick<MatchSummary, 'id' | 'teamA' | 'teamB' | 'maxOvers'>,
  balls: BallEvent[]
): MatchScorecard {
  const ordered = [...balls].sort((a, b) => a.seq - b.seq);
  const innings1 = buildInningsScorecard(1, match.teamA, match.teamB, ordered, match.maxOvers, null);
  const target = innings1.isComplete ? innings1.runs + 1 : null;
  const innings2 = buildInningsScorecard(2, match.teamB, match.teamA, ordered, match.maxOvers, target);

  const hasInnings2Balls = ordered.some((b) => b.innings === 2);
  const activeInnings = hasInnings2Balls || innings1.isComplete ? innings2 : innings1;

  const runsNeeded = target !== null ? Math.max(0, target - innings2.runs) : null;
  const ballsRemaining = target !== null ? Math.max(0, match.maxOvers * 6 - innings2.legalBalls) : null;
  const requiredRunRate =
    runsNeeded !== null && ballsRemaining !== null && ballsRemaining > 0
      ? Number(((runsNeeded * 6) / ballsRemaining).toFixed(2))
      : null;

  let resultText: string | null = null;
  if (innings1.isComplete && innings2.isComplete) {
    if (target !== null && innings2.runs >= target) {
      resultText = `${match.teamB.shortName} won by ${Math.max(1, 10 - innings2.wickets)} wickets`;
    } else if (innings2.runs === innings1.runs) {
      resultText = 'Match tied';
    } else {
      resultText = `${match.teamA.shortName} won by ${innings1.runs - innings2.runs} runs`;
    }
  }

  // Current partnership
  const activeBalls = ordered.filter((b) => b.innings === activeInnings.innings);
  let lastWicketIdx = -1;
  for (let i = activeBalls.length - 1; i >= 0; i--) {
    if (activeBalls[i].isWicket) {
      lastWicketIdx = i;
      break;
    }
  }
  const partnershipBalls = activeBalls.slice(lastWicketIdx + 1);
  const currentPartnership = {
    runs: partnershipBalls.reduce((s, b) => s + b.totalRuns, 0),
    balls: partnershipBalls.filter((b) => b.extraType !== 'wide').length,
  };

  // Top scorer across match
  const allBatters = [
    ...innings1.batters.map((b) => ({ ...b, team: match.teamA.name })),
    ...innings2.batters.map((b) => ({ ...b, team: match.teamB.name })),
  ];
  allBatters.sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const topScorer =
    allBatters.length > 0 && allBatters[0].runs > 0
      ? {
          name: allBatters[0].name,
          runs: allBatters[0].runs,
          balls: allBatters[0].balls,
          team: allBatters[0].team,
        }
      : null;

  // Best bowler across match
  const allBowlers = [
    ...innings1.bowlers.map((b) => ({ ...b, team: match.teamB.name })),
    ...innings2.bowlers.map((b) => ({ ...b, team: match.teamA.name })),
  ];
  allBowlers.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
  const bestBowler =
    allBowlers.length > 0 && (allBowlers[0].wickets > 0 || allBowlers[0].legalBalls > 0)
      ? {
          name: allBowlers[0].name,
          wickets: allBowlers[0].wickets,
          runs: allBowlers[0].runs,
          overs: allBowlers[0].overs,
          team: allBowlers[0].team,
        }
      : null;

  return {
    matchId: match.id,
    innings1,
    innings2,
    activeInnings,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    topScorer,
    bestBowler,
    resultText,
    currentPartnership,
  };
}

export function buildMatchFactSheet(match: MatchSummary, balls: BallEvent[]): MatchFactSheet {
  const card = computeMatchScorecard(match, balls);
  const lastBallObj = balls.length > 0 ? balls[balls.length - 1] : null;
  const recentOvers = [...card.innings1.oversList, ...card.innings2.oversList].slice(-6).map((o) => ({
    innings: o.innings,
    over: o.over,
    runs: o.runs,
    wickets: o.wickets,
    bowler: o.bowler,
  }));

  const mapInnings = (inn: InningsScorecard) => ({
    team: inn.battingTeam.name,
    score: `${inn.runs}/${inn.wickets}`,
    overs: inn.overs,
    runRate: inn.runRate.toFixed(2),
    extras: inn.extras.total,
    batters: inn.batters.map((b) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      sr: b.strikeRate,
      status: b.isOut ? b.dismissal : 'not out',
    })),
    bowlers: inn.bowlers.map((b) => ({
      name: b.name,
      overs: b.overs,
      runs: b.runs,
      wickets: b.wickets,
      economy: b.economy,
    })),
    fallOfWickets: inn.fallOfWickets,
  });

  return {
    matchTitle: match.title,
    venue: match.venue,
    format: match.format,
    maxOvers: match.maxOvers,
    currentInnings: card.activeInnings.innings,
    status: match.status,
    score: `${card.activeInnings.runs}/${card.activeInnings.wickets}`,
    overs: card.activeInnings.overs,
    runRate: card.activeInnings.runRate.toFixed(2),
    target: card.target,
    runsNeeded: card.runsNeeded,
    ballsRemaining: card.ballsRemaining,
    requiredRunRate: card.requiredRunRate !== null ? card.requiredRunRate.toFixed(2) : null,
    battingTeam: card.activeInnings.battingTeam.name,
    bowlingTeam: card.activeInnings.bowlingTeam.name,
    totalBallsRecorded: balls.length,
    lastBall: lastBallObj
      ? `${lastBallObj.displayOver} ${lastBallObj.bowler} to ${lastBallObj.striker}: ${lastBallObj.label} (${lastBallObj.totalRuns} run${lastBallObj.totalRuns === 1 ? '' : 's'}${lastBallObj.isWicket ? `, WICKET ${lastBallObj.wicketType}` : ''})`
      : null,
    innings1: mapInnings(card.innings1),
    innings2: mapInnings(card.innings2),
    topScorer: card.topScorer,
    bestBowler: card.bestBowler,
    recentOvers,
    resultText: card.resultText,
  };
}

export function computeLeaderboard(predictions: PredictionRecord[]): LeaderboardEntry[] {
  const byUser = new Map<
    string,
    { userId: string; userName: string; points: number; predictions: number; exactHits: number; closeHits: number }
  >();
  for (const pred of predictions) {
    let entry = byUser.get(pred.userId);
    if (!entry) {
      entry = {
        userId: pred.userId,
        userName: pred.userName,
        points: 0,
        predictions: 0,
        exactHits: 0,
        closeHits: 0,
      };
      byUser.set(pred.userId, entry);
    }
    entry.predictions += 1;
    if (pred.status === 'scored' && pred.points !== null) {
      entry.points += pred.points;
      if (pred.points === 10) entry.exactHits += 1;
      if (pred.points === 3) entry.closeHits += 1;
    }
  }
  return Array.from(byUser.values())
    .sort((a, b) => b.points - a.points || b.exactHits - a.exactHits || a.userName.localeCompare(b.userName))
    .map((entry, idx) => ({ rank: idx + 1, ...entry }));
}

export function mergeBallIdempotently(existing: BallEvent[], incoming: BallEvent): BallEvent[] {
  const idx = existing.findIndex((b) => b.seq === incoming.seq && b.cycle === incoming.cycle);
  if (idx !== -1) {
    const copy = existing.slice();
    copy[idx] = incoming;
    return copy;
  }
  // If a new cycle started, keep only the latest cycle balls for live scorecard clarity
  const sameCycle =
    existing.length > 0 && incoming.cycle > existing[existing.length - 1].cycle
      ? [incoming]
      : [...existing, incoming];
  return sameCycle.sort((a, b) => a.seq - b.seq);
}
