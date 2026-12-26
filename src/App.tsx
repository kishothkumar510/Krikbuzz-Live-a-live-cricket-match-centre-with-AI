import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, ListOrdered, MessageSquare, Sparkles, Trophy } from 'lucide-react';
import { computeMatchScorecard, mergeBallIdempotently } from './shared/cricket';
import type {
  BallEvent,
  ChatMessage,
  InningsHighlight,
  LeaderboardEntry,
  MatchScorecard,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from './shared/types';
import { api } from './utils/api';
import { useMatchSocket } from './hooks/useMatchSocket';
import { TopBar, type NavView } from './components/TopBar';
import { ScoreboardHero } from './components/ScoreboardHero';
import { RunsPerOverChart } from './components/RunsPerOverChart';
import { BallByBallFeed } from './components/BallByBallFeed';
import { PredictionPanel } from './components/PredictionPanel';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskMatchPanel } from './components/AskMatchPanel';
import { FullScorecardView } from './components/FullScorecardView';
import { AdminControlsView, MatchesView } from './components/MatchesAndAdminView';
import { AuthModal } from './components/AuthModal';

type RightTab = 'predict' | 'leaderboard' | 'chat' | 'ask';

const OFFLINE_CACHE_KEY = 'krikbuzz_offline_scorecard_v1';

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('live');
  const [rightTab, setRightTab] = useState<RightTab>('predict');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Auth held strictly in memory (never localStorage)
  const [user, setUser] = useState<PublicUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Match & realtime data
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [activeMatch, setActiveMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [activeClients, setActiveClients] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [replayedNotice, setReplayedNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);

  const wicketAlertsRef = useRef(wicketAlertsEnabled);
  wicketAlertsRef.current = wicketAlertsEnabled;

  // Apply light/dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [theme]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Load initial match list & active match snapshot (with offline scorecard fallback)
  const loadMatchData = useCallback(async (matchId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [listRes, matchRes, ballsRes, lbRes, chatRes] = await Promise.all([
        api.listMatches(),
        api.getMatch(matchId),
        api.getBallsSince(matchId, 0),
        api.getLeaderboard(matchId),
        api.getChat(matchId),
      ]);
      setMatches(listRes.matches);
      setActiveMatch(matchRes.match);
      setBalls(ballsRes.balls);
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
      setActiveClients(matchRes.activeClients);

      // Save non-sensitive scorecard snapshot for offline PWA bonus
      try {
        localStorage.setItem(
          OFFLINE_CACHE_KEY,
          JSON.stringify({ match: matchRes.match, balls: ballsRes.balls, savedAt: Date.now() })
        );
      } catch {
        // ignore storage quota errors
      }
    } catch {
      // Attempt offline cache recovery
      try {
        const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as { match: MatchSummary; balls: BallEvent[] };
          setActiveMatch(cached.match);
          setBalls(cached.balls);
          setLoadError('Showing saved offline scorecard while reconnecting.');
          return;
        }
      } catch {
        // ignore
      }
      setLoadError('Unable to load live match data. Please check your connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatchData(activeMatchId);
  }, [activeMatchId, loadMatchData]);

  // Fetch authenticated user's predictions when signed in or match changes
  useEffect(() => {
    if (!token || !user) {
      setMyPredictions([]);
      return;
    }
    api
      .getMyPredictions(activeMatchId, token)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => undefined);
  }, [activeMatchId, token, user]);

  // Realtime WebSocket subscription with ordered ?since=<seq> replay
  const initialSeq = balls.length > 0 ? balls[balls.length - 1].seq : 0;

  const { connectionState, lastReplayedCount } = useMatchSocket({
    matchId: activeMatchId,
    initialSeq,
    enabled: !loading && Boolean(activeMatch),
    onBall: useCallback(
      (ball: BallEvent, summary: MatchSummary, replayed: boolean) => {
        setBalls((prev) => mergeBallIdempotently(prev, ball));
        setActiveMatch(summary);
        setMatches((prev) => prev.map((m) => (m.id === summary.id ? summary : m)));

        // Bonus: push notification on wickets
        if (!replayed && ball.isWicket && wicketAlertsRef.current) {
          const title = `WICKET! ${summary.runs}/${summary.wickets} (${summary.overs})`;
          const body = `${ball.bowler} dismisses ${ball.dismissedBatter ?? ball.striker} (${ball.wicketType ?? 'out'}).`;
          showToast(`${title} — ${body}`);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(title, { body });
          }
        }
      },
      [showToast]
    ),
    onCommentaryUpdate: useCallback((seq: number, commentary: string, status: 'ready' | 'fallback') => {
      setBalls((prev) =>
        prev.map((b) => (b.seq === seq ? { ...b, commentary, aiCommentaryStatus: status } : b))
      );
    }, []),
    onChat: useCallback((message: ChatMessage) => {
      setChatMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    }, []),
    onLeaderboard: useCallback(
      (entries: LeaderboardEntry[], scoredOver?: { innings: 1 | 2; over: number; runs: number; bucket: PredictionBucket }) => {
        setLeaderboard(entries);
        if (scoredOver) {
          showToast(`Over ${scoredOver.over} complete: ${scoredOver.runs} runs (${scoredOver.bucket}). Leaderboard updated.`);
        }
        if (token) {
          api
            .getMyPredictions(activeMatchId, token)
            .then((res) => setMyPredictions(res.predictions))
            .catch(() => undefined);
        }
      },
      [activeMatchId, token, showToast]
    ),
    onInningsSummary: useCallback((summary: InningsHighlight) => {
      setActiveMatch((prev) => {
        if (!prev) return prev;
        return summary.innings === 1
          ? { ...prev, innings1Summary: summary }
          : { ...prev, innings2Summary: summary };
      });
    }, []),
    onMatchReset: useCallback((summary: MatchSummary) => {
      setBalls([]);
      setActiveMatch(summary);
      setMyPredictions([]);
      showToast(`New live match cycle #${summary.cycle} started.`);
    }, [showToast]),
    onPresence: useCallback((count: number) => {
      setActiveClients(count);
    }, []),
  });

  useEffect(() => {
    if (lastReplayedCount > 0) {
      setReplayedNotice(`Caught up seamlessly — replayed ${lastReplayedCount} missed ball${lastReplayedCount === 1 ? '' : 's'} in order.`);
      const t = window.setTimeout(() => setReplayedNotice(null), 5000);
      return () => clearTimeout(t);
    }
  }, [lastReplayedCount]);

  // Derived scorecard always exact to the ball
  const scorecard: MatchScorecard | null = useMemo(() => {
    if (!activeMatch) return null;
    return computeMatchScorecard(activeMatch, balls);
  }, [activeMatch, balls]);

  const handleToggleWicketAlerts = async () => {
    if (!wicketAlertsEnabled) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission().catch(() => undefined);
      }
      setWicketAlertsEnabled(true);
      showToast('Wicket alerts enabled.');
    } else {
      setWicketAlertsEnabled(false);
      showToast('Wicket alerts muted.');
    }
  };

  const handleAuthSuccess = (newToken: string, newUser: PublicUser) => {
    setToken(newToken);
    setUser(newUser);
    showToast(`Signed in as ${newUser.name}.`);
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setMyPredictions([]);
    if (activeView === 'admin') setActiveView('live');
    showToast('Signed out.');
  };

  const handleSelectMatch = (id: string) => {
    setActiveMatchId(id);
    setActiveView('live');
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] pb-20 md:pb-10">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 sm:pt-6">
        {loadError && !activeMatch && (
          <div role="alert" className="rounded-2xl border border-[#E5484D]/40 bg-[#E5484D]/10 p-6 text-center text-sm text-[#FFB3B5]">
            {loadError}
          </div>
        )}

        {loading && !activeMatch && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12" aria-busy="true">
            <div className="space-y-5 lg:col-span-8">
              <div className="h-64 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
              <div className="h-44 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
              <div className="h-72 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
            </div>
            <div className="lg:col-span-4">
              <div className="h-[520px] animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
            </div>
          </div>
        )}

        {activeMatch && scorecard && (
          <>
            {loadError && (
              <div role="status" className="mb-4 rounded-xl border border-[var(--border-amber)] bg-[var(--accent-amber)]/10 px-4 py-2 text-xs text-[var(--accent-amber)]">
                {loadError}
              </div>
            )}

            {activeView === 'live' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                {/* Main match column */}
                <div className="space-y-5 lg:col-span-8">
                  <ScoreboardHero
                    match={activeMatch}
                    scorecard={scorecard}
                    connectionState={connectionState}
                    activeClients={activeClients}
                    wicketAlertsEnabled={wicketAlertsEnabled}
                    onToggleWicketAlerts={() => void handleToggleWicketAlerts()}
                    onOpenScorecard={() => setActiveView('scorecard')}
                    theme={theme}
                    onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                    replayedNotice={replayedNotice}
                  />

                  <RunsPerOverChart scorecard={scorecard} maxOvers={activeMatch.maxOvers} />

                  <BallByBallFeed balls={balls} loading={loading} />
                </div>

                {/* Right interactive panel (sticky on desktop) */}
                <aside
                  aria-label="Predictions, leaderboard, chat and AI match assistant"
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-4 lg:sticky lg:top-20"
                >
                  <div
                    className="grid grid-cols-4 gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-1 mb-5"
                    role="tablist"
                    aria-label="Match centre panels"
                  >
                    {(
                      [
                        { id: 'predict', label: 'Predict' },
                        { id: 'leaderboard', label: 'Ranks' },
                        { id: 'chat', label: 'Chat' },
                        { id: 'ask', label: 'Ask AI' },
                      ] as Array<{ id: RightTab; label: string }>
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={rightTab === t.id}
                        onClick={() => setRightTab(t.id)}
                        className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          rightTab === t.id
                            ? 'bg-[var(--accent-amber)] text-[#12100C]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {rightTab === 'predict' && (
                    <PredictionPanel
                      matchId={activeMatch.id}
                      scorecard={scorecard}
                      maxOvers={activeMatch.maxOvers}
                      user={user}
                      token={token}
                      predictions={myPredictions}
                      onPredictionCreated={(pred) => setMyPredictions((prev) => [pred, ...prev])}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  )}
                  {rightTab === 'leaderboard' && (
                    <LeaderboardPanel entries={leaderboard} currentUserId={user?.id} />
                  )}
                  {rightTab === 'chat' && (
                    <ChatPanel
                      matchId={activeMatch.id}
                      messages={chatMessages}
                      user={user}
                      token={token}
                      onMessageSent={(msg) =>
                        setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
                      }
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  )}
                  {rightTab === 'ask' && <AskMatchPanel matchId={activeMatch.id} />}
                </aside>
              </div>
            )}

            {activeView === 'scorecard' && <FullScorecardView scorecard={scorecard} />}

            {activeView === 'matches' && (
              <MatchesView
                matches={matches}
                activeMatchId={activeMatchId}
                onSelectMatch={handleSelectMatch}
              />
            )}

            {activeView === 'admin' && (
              <AdminControlsView
                match={activeMatch}
                user={user}
                token={token}
                onUpdated={() => void loadMatchData(activeMatch.id)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile bottom tab bar — compact (h-14) keeping total sticky <= 15% of 844px mobile viewport */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid h-14 grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-md md:hidden pb-safe"
      >
        {(
          [
            { id: 'live', label: 'Live', Icon: BarChart3, action: () => { setActiveView('live'); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
            { id: 'scorecard', label: 'Card', Icon: ListOrdered, action: () => setActiveView('scorecard') },
            { id: 'predict', label: 'Predict', Icon: Trophy, action: () => { setActiveView('live'); setRightTab('predict'); } },
            { id: 'chat', label: 'Chat', Icon: MessageSquare, action: () => { setActiveView('live'); setRightTab('chat'); } },
            { id: 'ask', label: 'Ask AI', Icon: Sparkles, action: () => { setActiveView('live'); setRightTab('ask'); } },
          ] as const
        ).map(({ id, label, Icon, action }) => {
          const isActive =
            activeView === 'scorecard'
              ? id === 'scorecard'
              : activeView === 'live'
                ? (rightTab === 'leaderboard' ? id === 'live' : id === rightTab)
                : false;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                action();
                if (id === 'predict' || id === 'chat' || id === 'ask') {
                  window.setTimeout(() => {
                    document.querySelector('aside')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 60);
                }
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive ? 'text-[var(--accent-amber)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-intrusive toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 left-1/2 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-xl border border-[var(--border-amber)] bg-[var(--bg-surface-elevated)] px-4 py-2.5 text-center text-xs font-medium text-[var(--text-primary)] shadow-xl md:bottom-6"
        >
          {toast}
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
