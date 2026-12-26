import crypto from 'crypto';
import type { BallEvent, ExtraType, WicketType } from '../src/shared/types.ts';
import {
  computeMatchScorecard,
  getCompletedOverRuns,
  scorePrediction,
} from '../src/shared/cricket.ts';
import { generateBallCommentary, generateInningsSummary } from './ai.ts';
import { store } from './store.ts';
import { wsHub } from './wsHub.ts';

export type ForcedOutcome = '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'wd' | 'nb';

interface DeliverySample {
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  label: string;
}

function sampleRandomDelivery(): DeliverySample {
  const r = Math.random();
  if (r < 0.24) return { batterRuns: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '0' };
  if (r < 0.50) return { batterRuns: 1, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '1' };
  if (r < 0.62) return { batterRuns: 2, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '2' };
  if (r < 0.77) return { batterRuns: 4, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '4' };
  if (r < 0.87) return { batterRuns: 6, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '6' };
  if (r < 0.93) {
    const types: WicketType[] = ['caught', 'bowled', 'lbw', 'caught', 'stumped'];
    return {
      batterRuns: 0,
      extraRuns: 0,
      extraType: 'none',
      isLegal: true,
      isWicket: true,
      wicketType: types[Math.floor(Math.random() * types.length)],
      label: 'W',
    };
  }
  if (r < 0.97) return { batterRuns: 0, extraRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null, label: 'wd' };
  return { batterRuns: 1, extraRuns: 1, extraType: 'noball', isLegal: false, isWicket: false, wicketType: null, label: '1nb' };
}

function sampleFromForced(outcome: ForcedOutcome): DeliverySample {
  switch (outcome) {
    case '0': return { batterRuns: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '0' };
    case '1': return { batterRuns: 1, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '1' };
    case '2': return { batterRuns: 2, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '2' };
    case '3': return { batterRuns: 3, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '3' };
    case '4': return { batterRuns: 4, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '4' };
    case '6': return { batterRuns: 6, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: false, wicketType: null, label: '6' };
    case 'W': return { batterRuns: 0, extraRuns: 0, extraType: 'none', isLegal: true, isWicket: true, wicketType: 'caught', label: 'W' };
    case 'wd': return { batterRuns: 0, extraRuns: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null, label: 'wd' };
    case 'nb': return { batterRuns: 1, extraRuns: 1, extraType: 'noball', isLegal: false, isWicket: false, wicketType: null, label: '1nb' };
  }
}

class MatchSimulator {
  private timers = new Map<string, NodeJS.Timeout>();
  private resetPending = new Set<string>();

  startDemoLoop() {
    const demo = store.getMatchRecord('demo');
    if (!demo) return;

    // Seed initial opening balls if store is completely fresh so first paint is rich
    if (store.getBalls('demo').length === 0) {
      const openingSequence: ForcedOutcome[] = ['1', '4', '0', '6', '2', '1', '0', 'W', '4', '1'];
      for (const outcome of openingSequence) {
        this.deliverBall('demo', outcome, false);
      }
    }

    if (demo.simulatorRunning) {
      this.scheduleNext('demo', demo.simulatorIntervalMs);
    }
  }

  private scheduleNext(matchId: string, delayMs: number) {
    const existing = this.timers.get(matchId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.timers.delete(matchId);
      const match = store.getMatchRecord(matchId);
      if (!match || !match.simulatorRunning) return;
      this.deliverBall(matchId, undefined, true);
      if (match.simulatorRunning && !this.resetPending.has(matchId)) {
        this.scheduleNext(matchId, match.simulatorIntervalMs);
      }
    }, delayMs);

    this.timers.set(matchId, timer);
  }

  pause(matchId: string) {
    store.setSimulatorRunning(matchId, false);
    const existing = this.timers.get(matchId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(matchId);
    }
  }

  resume(matchId: string) {
    const match = store.getMatchRecord(matchId);
    if (!match) return;
    store.setSimulatorRunning(matchId, true);
    this.scheduleNext(matchId, 1200);
  }

  reset(matchId: string) {
    this.resetPending.delete(matchId);
    const resetMatch = store.resetMatchCycle(matchId);
    if (!resetMatch) return undefined;
    const summary = store.buildMatchSummary(resetMatch);
    wsHub.broadcast(matchId, {
      type: 'match_reset',
      matchId,
      cycle: resetMatch.cycle,
      scorecard: summary,
    });
    if (resetMatch.simulatorRunning) {
      this.scheduleNext(matchId, resetMatch.simulatorIntervalMs);
    }
    return summary;
  }

  private determineNextState(matchId: string) {
    const match = store.getMatchRecord(matchId)!;
    const balls = store.getBalls(matchId);
    const card = computeMatchScorecard(match, balls);

    if (card.innings1.isComplete && card.innings2.isComplete) {
      return { finished: true as const };
    }

    const active = card.activeInnings;
    const inningsBalls = balls.filter((b) => b.innings === active.innings);
    const lastBall = inningsBalls.at(-1) ?? null;

    // Determine striker / non-striker with strike rotation
    let striker = active.battingTeam.players[0];
    let nonStriker = active.battingTeam.players[1];

    if (lastBall) {
      striker = lastBall.striker;
      nonStriker = lastBall.nonStriker;

      if (lastBall.isWicket) {
        const outPlayers = new Set(active.batters.filter((b) => b.isOut).map((b) => b.name));
        const nextBat = active.battingTeam.players.find(
          (p) => !outPlayers.has(p) && p !== lastBall.striker && p !== lastBall.nonStriker
        ) ?? active.battingTeam.players[active.wickets + 1] ?? 'Tailender';
        if (lastBall.dismissedBatter === lastBall.striker) {
          striker = nextBat;
        } else {
          nonStriker = nextBat;
        }
      } else {
        // Rotate strike on odd batter runs
        if (lastBall.batterRuns % 2 === 1) {
          const tmp = striker;
          striker = nonStriker;
          nonStriker = tmp;
        }
      }

      // Rotate strike at end of a completed over
      if (lastBall.isLegal && lastBall.ballInOver === 6) {
        const tmp = striker;
        striker = nonStriker;
        nonStriker = tmp;
      }
    }

    const overIndex = Math.floor(active.legalBalls / 6);
    const overNumber = overIndex + 1;
    const bowlerList = active.bowlingTeam.bowlers;
    const bowler = bowlerList[overIndex % bowlerList.length];

    return {
      finished: false as const,
      innings: active.innings,
      overNumber,
      legalInCurrentOver: active.legalBalls % 6,
      striker,
      nonStriker,
      bowler,
      bowlingTeam: active.bowlingTeam,
    };
  }

  private scorePendingPredictionsForOver(matchId: string, innings: 1 | 2, over: number) {
    const match = store.getMatchRecord(matchId);
    if (!match) return;
    const balls = store.getBalls(matchId);
    const result = getCompletedOverRuns(balls, innings, over, match.maxOvers);
    if (!result.isComplete) return;

    const preds = store.getPredictions(matchId);
    let changed = false;
    let actualBucket = '0-5' as const;

    for (const pred of preds) {
      if (pred.status === 'pending' && pred.innings === innings && pred.over === over) {
        const scored = scorePrediction(pred.bucket, result.runs);
        pred.actualRuns = result.runs;
        pred.actualBucket = scored.actualBucket;
        pred.points = scored.points;
        pred.status = 'scored';
        store.saveScoredPrediction(pred);
        changed = true;
      }
    }

    const scoredSample = scorePrediction('6-10', result.runs);
    actualBucket = scoredSample.actualBucket as '0-5';
    store.seedBotPredictionIfNeeded(matchId, innings, over, result.runs, scoredSample.actualBucket);

    if (changed || matchId === 'demo') {
      wsHub.broadcast(matchId, {
        type: 'leaderboard',
        matchId,
        entries: store.getLeaderboard(matchId),
        scoredOver: { innings, over, runs: result.runs, bucket: scoredSample.actualBucket },
      });
    }
  }

  deliverBall(matchId: string, forcedOutcome?: ForcedOutcome, generateAi = true): BallEvent | null {
    const match = store.getMatchRecord(matchId);
    if (!match) return null;

    const state = this.determineNextState(matchId);
    if (state.finished) {
      if (matchId === 'demo' && !this.resetPending.has(matchId)) {
        this.resetPending.add(matchId);
        setTimeout(() => {
          this.reset('demo');
        }, 4500);
      }
      return null;
    }

    const sample = forcedOutcome ? sampleFromForced(forcedOutcome) : sampleRandomDelivery();
    const existingBalls = store.getBalls(matchId);
    const seq = (existingBalls.at(-1)?.seq ?? 0) + 1;
    const ballInOver = sample.isLegal ? state.legalInCurrentOver + 1 : state.legalInCurrentOver;
    const displayOver = sample.isLegal
      ? ballInOver === 6
        ? `${state.overNumber}.0`
        : `${state.overNumber - 1}.${ballInOver}`
      : `${state.overNumber - 1}.${ballInOver}`;

    const fielder = sample.isWicket
      ? state.bowlingTeam.players[Math.floor(Math.random() * state.bowlingTeam.players.length)]
      : null;

    const deliveryTotal = sample.batterRuns + sample.extraRuns;
    const initialCommentary = sample.isWicket
      ? `Wicket! ${state.bowler} dismisses ${state.striker} at ${displayOver}.`
      : sample.batterRuns === 6
        ? `Six! ${state.striker} clears the boundary off ${state.bowler}.`
        : sample.batterRuns === 4
          ? `Four! ${state.striker} strikes ${state.bowler} to the fence.`
          : sample.extraType === 'wide'
            ? `Wide delivery from ${state.bowler}.`
            : sample.extraType === 'noball'
              ? `No-ball by ${state.bowler} — free hit ahead.`
              : `${state.bowler} to ${state.striker}: ${deliveryTotal} run${deliveryTotal === 1 ? '' : 's'}.`;

    const ball: BallEvent = {
      id: `${matchId}-c${match.cycle}-s${seq}-${crypto.randomBytes(2).toString('hex')}`,
      matchId,
      cycle: match.cycle,
      seq,
      innings: state.innings,
      over: state.overNumber,
      ballInOver,
      displayOver,
      isLegal: sample.isLegal,
      batterRuns: sample.batterRuns,
      extraRuns: sample.extraRuns,
      extraType: sample.extraType,
      totalRuns: sample.batterRuns + sample.extraRuns,
      isWicket: sample.isWicket,
      wicketType: sample.wicketType,
      dismissedBatter: sample.isWicket ? state.striker : null,
      fielder,
      striker: state.striker,
      nonStriker: state.nonStriker,
      bowler: state.bowler,
      label: sample.label,
      commentary: initialCommentary,
      aiCommentaryStatus: 'pending',
      createdAt: new Date().toISOString(),
    };

    // 1. Persist synchronously
    store.appendBall(ball);

    // 2. Broadcast immediately (<10ms) — AI commentary NEVER blocks the live feed!
    const summary = store.buildMatchSummary(match);
    wsHub.broadcast(matchId, {
      type: 'ball',
      seq: ball.seq,
      matchId,
      ball,
      scorecard: summary,
    });

    // 3. Score predictions if this ball completed the over
    if (ball.isLegal && ball.ballInOver === 6) {
      this.scorePendingPredictionsForOver(matchId, ball.innings, ball.over);
    }

    // 4. Generate AI 1-line commentary asynchronously (non-blocking)
    const cycleAtStart = match.cycle;
    if (generateAi) {
      void generateBallCommentary(ball).then(({ text, status }) => {
        if (store.getMatchRecord(matchId)?.cycle !== cycleAtStart) return;
        const updated = store.updateBallCommentary(matchId, ball.seq, text, status);
        if (updated) {
          wsHub.broadcast(matchId, {
            type: 'commentary_update',
            matchId,
            seq: ball.seq,
            commentary: text,
            status,
          });
        }
      });
    } else {
      store.updateBallCommentary(matchId, ball.seq, initialCommentary, 'fallback');
    }

    // 5. Check if innings just completed -> trigger G2 AI innings summary + schedule demo loop reset if innings 2 ended
    const updatedCard = computeMatchScorecard(match, store.getBalls(matchId));
    if (ball.innings === 1 && updatedCard.innings1.isComplete && !match.innings1Summary) {
      this.scorePendingPredictionsForOver(matchId, 1, ball.over);
      void generateInningsSummary(updatedCard.innings1).then((highlight) => {
        if (store.getMatchRecord(matchId)?.cycle !== cycleAtStart) return;
        store.setInningsSummary(matchId, highlight);
        wsHub.broadcast(matchId, {
          type: 'innings_summary',
          matchId,
          summary: highlight,
        });
      });
    }

    if (ball.innings === 2 && updatedCard.innings2.isComplete && !match.innings2Summary) {
      this.scorePendingPredictionsForOver(matchId, 2, ball.over);
      void generateInningsSummary(updatedCard.innings2).then((highlight) => {
        if (store.getMatchRecord(matchId)?.cycle !== cycleAtStart) return;
        store.setInningsSummary(matchId, highlight);
        wsHub.broadcast(matchId, {
          type: 'innings_summary',
          matchId,
          summary: highlight,
        });
      });

      if (matchId === 'demo' && !this.resetPending.has(matchId)) {
        this.resetPending.add(matchId);
        setTimeout(() => {
          this.reset('demo');
        }, 5500);
      }
    }

    return ball;
  }

  stopAll() {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}

export const simulator = new MatchSimulator();
