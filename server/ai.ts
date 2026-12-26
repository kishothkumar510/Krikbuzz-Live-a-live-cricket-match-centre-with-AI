import { GoogleGenAI } from '@google/genai';
import type { BallEvent, InningsHighlight, InningsScorecard, MatchFactSheet } from '../src/shared/types.ts';

const MODEL = 'gemini-helium';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// Fast local abuse check for instant HTTP 422 blocking before hitting the LLM
const SEVERE_ABUSE_PATTERNS = [
  /\b(fuck|fucking|shit|bastard|asshole|bitch|cunt|motherfucker|slut|whore)\b/i,
  /\b(idiot|moron|retard|kill yourself|kys|die you|scumbag)\b/i,
  /\b(stupid\s+(idiot|fool|dog)|hate\s+you|go\s+to\s+hell|shut\s+the\s+fuck)\b/i,
  /\b(nigger|faggot|chink|paki|spic)\b/i,
];

function deterministicBallCommentary(ball: BallEvent): string {
  if (ball.isWicket) {
    const typeText = ball.wicketType ? ball.wicketType : 'out';
    const fielderText = ball.fielder ? ` (${ball.fielder})` : '';
    return `WICKET! ${ball.bowler} removes ${ball.dismissedBatter ?? ball.striker}, ${typeText}${fielderText} at ${ball.displayOver}.`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowler} down the leg side, ${ball.extraRuns} extra run added.`;
  }
  if (ball.extraType === 'noball') {
    return `No-ball by ${ball.bowler} — ${ball.totalRuns} total runs added and free delivery coming.`;
  }
  if (ball.batterRuns === 6) {
    return `Six! ${ball.striker} launches ${ball.bowler} clean over the ropes at ${ball.displayOver}.`;
  }
  if (ball.batterRuns === 4) {
    return `Four! ${ball.striker} cracks ${ball.bowler} through the gap to the boundary.`;
  }
  if (ball.batterRuns === 0 && ball.extraRuns === 0) {
    return `Dot ball — ${ball.bowler} hits a tight line to ${ball.striker} at ${ball.displayOver}.`;
  }
  return `${ball.striker} takes ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} off ${ball.bowler} at ${ball.displayOver}.`;
}

export async function generateBallCommentary(ball: BallEvent): Promise<{ text: string; status: 'ready' | 'fallback' }> {
  const ai = getClient();
  if (!ai) {
    return { text: deterministicBallCommentary(ball), status: 'fallback' };
  }

  const fact = {
    over: ball.displayOver,
    innings: ball.innings,
    bowler: ball.bowler,
    striker: ball.striker,
    nonStriker: ball.nonStriker,
    batterRuns: ball.batterRuns,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    fielder: ball.fielder,
  };

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: MODEL,
        system_instruction:
          'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively commentary sentence (max 22 words) describing ONLY the delivery in the JSON. Never invent shot angles, crowd numbers, stadium weather, speeds, or player totals that are not in the JSON. Plain text only, no quotes.',
        input: JSON.stringify(fact),
        generation_config: { thinking_level: 'minimal' },
        store: false,
      }),
      4500,
      'AI commentary'
    );
    const text = interaction.output_text?.trim().replace(/\s+/g, ' ');
    if (text && text.length > 4) {
      return { text, status: 'ready' };
    }
    return { text: deterministicBallCommentary(ball), status: 'fallback' };
  } catch (err) {
    console.warn('[AI commentary] fallback used:', err instanceof Error ? err.message : String(err));
    return { text: deterministicBallCommentary(ball), status: 'fallback' };
  }
}

export async function moderateChatMessage(text: string): Promise<{ allowed: boolean; reason?: string }> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  for (const pattern of SEVERE_ABUSE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { allowed: false, reason: 'Message blocked by moderation: abusive or disrespectful language is not allowed.' };
    }
  }

  const ai = getClient();
  if (!ai) {
    return { allowed: true };
  }

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: MODEL,
        system_instruction:
          'You moderate a live cricket fan chat. Return JSON indicating whether the message is safe for sports fans. Block hate speech, slurs, harassment, threats, explicit sexual content, personal insults targeting players/fans, or obvious spam. Allow normal passionate cricket banter like "What a shot!", "Bad bowling over", "Come on India!".',
        input: `Message to evaluate: ${JSON.stringify(trimmed)}`,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              allowed: { type: 'boolean' },
              reason: { type: 'string' },
            },
            required: ['allowed', 'reason'],
          },
        },
        store: false,
      }),
      1500,
      'AI moderation'
    );
    const raw = interaction.output_text?.trim();
    if (!raw) return { allowed: true };
    const parsed = JSON.parse(raw) as { allowed: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Message blocked by AI moderation.',
      };
    }
    return { allowed: true };
  } catch (err) {
    console.warn('[AI moderation] pass-through on upstream error:', err instanceof Error ? err.message : String(err));
    return { allowed: true };
  }
}

function deterministicGroundedAnswer(question: string, facts: MatchFactSheet): string {
  const q = question.toLowerCase();
  if (facts.totalBallsRecorded === 0) {
    return 'No deliveries have been bowled yet in this match, so there are no live stats available to answer that yet.';
  }
  if (q.includes('top scorer') || q.includes('highest scorer') || q.includes('most runs') || q.includes('leading run')) {
    if (!facts.topScorer) return 'No runs have been scored off the bat yet in the recorded match data.';
    return `${facts.topScorer.name} (${facts.topScorer.team}) is the top scorer with ${facts.topScorer.runs} runs off ${facts.topScorer.balls} balls.`;
  }
  if (q.includes('best bowler') || q.includes('most wickets') || q.includes('leading wicket') || q.includes('top bowler')) {
    if (!facts.bestBowler) return 'No bowling figures have been recorded yet.';
    return `${facts.bestBowler.name} (${facts.bestBowler.team}) leads the bowling with ${facts.bestBowler.wickets} wicket${facts.bestBowler.wickets === 1 ? '' : 's'} for ${facts.bestBowler.runs} runs in ${facts.bestBowler.overs} overs.`;
  }
  if (q.includes('score') || q.includes('run rate') || q.includes('over')) {
    const chase = facts.target !== null ? ` Target is ${facts.target} (${facts.runsNeeded} needed from ${facts.ballsRemaining} balls, RRR ${facts.requiredRunRate}).` : '';
    return `${facts.battingTeam} are ${facts.score} in ${facts.overs} overs (CRR ${facts.runRate}).${chase}`;
  }
  if (q.includes('last ball') || q.includes('latest')) {
    return facts.lastBall ? `Latest delivery: ${facts.lastBall}.` : 'No deliveries recorded yet.';
  }
  return `I can only answer using the recorded match data for ${facts.matchTitle} (${facts.battingTeam} ${facts.score} in ${facts.overs} overs). The available data does not contain enough information to answer that question.`;
}

export async function askTheMatch(question: string, facts: MatchFactSheet): Promise<{ answer: string; grounded: boolean }> {
  const ai = getClient();
  if (!ai) {
    return { answer: deterministicGroundedAnswer(question, facts), grounded: true };
  }

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: MODEL,
        system_instruction: [
          'You are the grounded stats engine for Krikbuzz Live.',
          'STRICT RULES:',
          '1. Answer ONLY using exact numbers and facts present inside MATCH_FACTS JSON.',
          '2. NEVER invent, guess, extrapolate, or use outside knowledge about players, weather, injuries, past matches, career records, pitch history, or future predictions.',
          '3. If the question asks anything not strictly answerable from MATCH_FACTS (for example: weather, crowd attendance, career stats, pitch report, upcoming schedule, or who will win), refuse clearly in 1-2 sentences and state that the stored live match data does not include that information.',
          '4. Keep answers concise (1-3 sentences), plain text, with exact numbers copied from MATCH_FACTS.',
        ].join('\n'),
        input: `MATCH_FACTS:\n${JSON.stringify(facts)}\n\nQUESTION: ${question.trim()}`,
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      6000,
      'AI ask'
    );
    const answer = interaction.output_text?.trim();
    if (!answer) {
      return { answer: deterministicGroundedAnswer(question, facts), grounded: true };
    }
    return { answer, grounded: true };
  } catch (err) {
    console.warn('[AI ask] fallback used:', err instanceof Error ? err.message : String(err));
    return { answer: deterministicGroundedAnswer(question, facts), grounded: true };
  }
}

export async function generateInningsSummary(innings: InningsScorecard): Promise<InningsHighlight> {
  const topBat = [...innings.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...innings.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bigOver = [...innings.oversList].sort((a, b) => b.runs - a.runs)[0];

  const fallbackHighlights: string[] = [
    topBat
      ? `${topBat.name} led ${innings.battingTeam.shortName} with ${topBat.runs} runs off ${topBat.balls} balls (SR ${topBat.strikeRate}).`
      : `${innings.battingTeam.name} posted ${innings.runs}/${innings.wickets} in ${innings.overs} overs.`,
    topBowl
      ? `${topBowl.name} returned ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (Econ ${topBowl.economy}).`
      : `Extras contributed ${innings.extras.total} runs to the total.`,
    bigOver
      ? `Highest-scoring over: Over ${bigOver.over} produced ${bigOver.runs} runs (${bigOver.bowler}).`
      : `Run rate finished at ${innings.runRate.toFixed(2)} per over.`,
  ];

  const fallback: InningsHighlight = {
    innings: innings.innings,
    teamName: innings.battingTeam.name,
    scoreText: `${innings.runs}/${innings.wickets} (${innings.overs} ov)`,
    summary: `${innings.battingTeam.name} closed Innings ${innings.innings} at ${innings.runs}/${innings.wickets} in ${innings.overs} overs at ${innings.runRate.toFixed(2)} runs per over.`,
    highlights: fallbackHighlights,
    generatedAt: new Date().toISOString(),
  };

  const ai = getClient();
  if (!ai) return fallback;

  try {
    const compact = {
      team: innings.battingTeam.name,
      score: `${innings.runs}/${innings.wickets}`,
      overs: innings.overs,
      runRate: innings.runRate,
      extras: innings.extras.total,
      batters: innings.batters.slice(0, 6).map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes })),
      bowlers: innings.bowlers.map((b) => ({ name: b.name, overs: b.overs, runs: b.runs, wickets: b.wickets, econ: b.economy })),
      oversRuns: innings.oversList.map((o) => ({ over: o.over, runs: o.runs, wickets: o.wickets, bowler: o.bowler })),
    };

    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction:
        'Summarize a completed cricket innings using ONLY the provided JSON stats. Return strict JSON with summary (1 crisp sentence) and highlights (array of exactly 3 short highlight strings using exact numbers from the JSON).',
      input: JSON.stringify(compact),
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            highlights: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['summary', 'highlights'],
        },
      },
      store: false,
    });
    const raw = interaction.output_text?.trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { summary: string; highlights: string[] };
    return {
      innings: innings.innings,
      teamName: innings.battingTeam.name,
      scoreText: fallback.scoreText,
      summary: parsed.summary || fallback.summary,
      highlights: Array.isArray(parsed.highlights) && parsed.highlights.length >= 3 ? parsed.highlights.slice(0, 3) : fallback.highlights,
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    console.warn('[AI innings summary] fallback used:', err instanceof Error ? err.message : String(err));
    return fallback;
  }
}
