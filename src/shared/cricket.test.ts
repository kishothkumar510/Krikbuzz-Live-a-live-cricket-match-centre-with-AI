import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketForRuns,
  calculateRunRate,
  computeLeaderboard,
  computeMatchScorecard,
  formatOvers,
  isOverLocked,
  mergeBallIdempotently,
  scorePrediction,
} from './cricket';
import type { BallEvent, PredictionRecord, TeamInfo } from './types';

const teamA: TeamInfo = {
  code: 'IND',
  name: 'India XI',
  shortName: 'IND',
  primaryColor: '#2563EB',
  players: ['R. Sharma', 'S. Gill', 'V. Kohli', 'S. Yadav'],
  bowlers: ['J. Bumrah', 'M. Siraj'],
};

const teamB: TeamInfo = {
  code: 'AUS',
  name: 'Australia XI',
  shortName: 'AUS',
  primaryColor: '#F5B731',
  players: ['T. Head', 'M. Marsh', 'G. Maxwell', 'S. Smith'],
  bowlers: ['P. Cummins', 'M. Starc'],
};

function makeBall(overrides: Partial<BallEvent>): BallEvent {
  return {
    id: `b-${overrides.seq ?? 1}`,
    matchId: 'demo',
    cycle: 1,
    seq: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    displayOver: '0.1',
    isLegal: true,
    batterRuns: 0,
    extraRuns: 0,
    extraType: 'none',
    totalRuns: 0,
    isWicket: false,
    wicketType: null,
    dismissedBatter: null,
    fielder: null,
    striker: 'R. Sharma',
    nonStriker: 'S. Gill',
    bowler: 'P. Cummins',
    label: '0',
    commentary: 'Dot ball.',
    aiCommentaryStatus: 'fallback',
    createdAt: '2026-12-26T00:00:00.000Z',
    ...overrides,
  };
}

test('formatOvers counts legal deliveries only', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(14), '2.2');
});

test('calculateRunRate returns exact rounded rate per 6 legal balls', () => {
  assert.equal(calculateRunRate(10, 0), 0);
  assert.equal(calculateRunRate(12, 6), 12);
  assert.equal(calculateRunRate(50, 23), 13.04);
});

test('scorePrediction awards 10 exact, 3 adjacent, 0 opposite', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');

  assert.equal(scorePrediction('0-5', 4).points, 10);
  assert.equal(scorePrediction('0-5', 8).points, 3);
  assert.equal(scorePrediction('0-5', 14).points, 0);
  assert.equal(scorePrediction('6-10', 3).points, 3);
  assert.equal(scorePrediction('6-10', 12).points, 3);
  assert.equal(scorePrediction('11+', 15).points, 10);
  assert.equal(scorePrediction('11+', 2).points, 0);
});

test('computeMatchScorecard handles wides, no-balls, wickets, overs and run rate correctly', () => {
  const balls: BallEvent[] = [
    makeBall({ seq: 1, over: 1, ballInOver: 1, displayOver: '0.1', batterRuns: 4, totalRuns: 4, label: '4' }),
    makeBall({ seq: 2, over: 1, ballInOver: 1, displayOver: '0.1', isLegal: false, extraType: 'wide', extraRuns: 1, totalRuns: 1, label: 'wd' }),
    makeBall({ seq: 3, over: 1, ballInOver: 2, displayOver: '0.2', batterRuns: 6, totalRuns: 6, label: '6' }),
    makeBall({ seq: 4, over: 1, ballInOver: 2, displayOver: '0.2', isLegal: false, extraType: 'noball', extraRuns: 1, batterRuns: 1, totalRuns: 2, label: '1nb' }),
    makeBall({ seq: 5, over: 1, ballInOver: 3, displayOver: '0.3', isWicket: true, wicketType: 'bowled', dismissedBatter: 'R. Sharma', label: 'W' }),
  ];

  const card = computeMatchScorecard({ id: 'demo', teamA, teamB, maxOvers: 6 }, balls);
  assert.equal(card.innings1.runs, 13);
  assert.equal(card.innings1.wickets, 1);
  assert.equal(card.innings1.legalBalls, 3);
  assert.equal(card.innings1.overs, '0.3');
  assert.equal(card.innings1.runRate, 26);
  assert.equal(card.innings1.extras.total, 2);
  assert.equal(card.innings1.extras.wides, 1);
  assert.equal(card.innings1.extras.noBalls, 1);
  assert.equal(card.topScorer?.name, 'R. Sharma');
  assert.equal(card.topScorer?.runs, 11);
  assert.equal(card.bestBowler?.name, 'P. Cummins');
  assert.equal(card.bestBowler?.wickets, 1);
  assert.equal(card.bestBowler?.runs, 13);
});

test('isOverLocked locks predictions as soon as the target over begins', () => {
  const balls: BallEvent[] = [
    makeBall({ seq: 1, innings: 1, over: 1, ballInOver: 1, displayOver: '0.1' }),
  ];
  assert.equal(isOverLocked(balls, 1, 1, 6), true);
  assert.equal(isOverLocked(balls, 1, 2, 6), false);
  assert.equal(isOverLocked(balls, 2, 1, 6), false);
});

test('computeLeaderboard ranks by total points then exact hits', () => {
  const preds: PredictionRecord[] = [
    { id: '1', matchId: 'demo', userId: 'u1', userName: 'Aarav', innings: 1, over: 2, bucket: '6-10', actualRuns: 8, actualBucket: '6-10', points: 10, status: 'scored', createdAt: '' },
    { id: '2', matchId: 'demo', userId: 'u2', userName: 'Maya', innings: 1, over: 2, bucket: '0-5', actualRuns: 8, actualBucket: '6-10', points: 3, status: 'scored', createdAt: '' },
    { id: '3', matchId: 'demo', userId: 'u2', userName: 'Maya', innings: 1, over: 3, bucket: '11+', actualRuns: 12, actualBucket: '11+', points: 10, status: 'scored', createdAt: '' },
  ];
  const board = computeLeaderboard(preds);
  assert.equal(board[0].userName, 'Maya');
  assert.equal(board[0].points, 13);
  assert.equal(board[1].userName, 'Aarav');
  assert.equal(board[1].points, 10);
});

test('mergeBallIdempotently deduplicates duplicate sequence numbers', () => {
  const b1 = makeBall({ seq: 1, label: '4', totalRuns: 4 });
  const b1Updated = makeBall({ seq: 1, label: '4', totalRuns: 4, commentary: 'Cracking drive!' });
  const merged = mergeBallIdempotently([b1], b1Updated);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].commentary, 'Cracking drive!');
});
