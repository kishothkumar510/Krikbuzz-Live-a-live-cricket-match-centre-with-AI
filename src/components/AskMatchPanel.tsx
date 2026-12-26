import { useRef, useState } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';
import { api, ApiError } from '../utils/api';

interface AskMatchPanelProps {
  matchId: string;
}

interface QaItem {
  id: string;
  question: string;
  answer: string;
  basedOnSeq: number;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What is the current run rate?',
  'What happened on the last ball?',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [history, setHistory] = useState<QaItem[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setError(null);
    setAsking(true);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: res.answer,
          basedOnSeq: res.basedOnSeq,
        },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Could not answer right now. Please try again.');
    } finally {
      setAsking(false);
    }
  };

  const toggleVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser. Type your question instead.');
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuestion(transcript);
          void ask(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
        setError('Could not capture voice audio. Check microphone permissions.');
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setError(null);
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Unable to start microphone.');
    }
  };

  return (
    <div className="flex flex-col h-[420px]">
      <div className="pb-2.5 border-b border-[var(--border-subtle)]">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Ask the match</h3>
        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
          Grounded strictly in stored ball data — refuses questions outside live stats.
        </p>
      </div>

      {/* Quick suggestions */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void ask(s)}
            disabled={asking}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-amber)] hover:text-[var(--text-primary)] transition-colors"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Q&A history */}
      <div className="feed-scroll mt-3 flex-1 overflow-y-auto space-y-3 pr-1">
        {asking && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 p-3 text-xs text-[var(--text-muted)]">
            Checking stored match data...
          </div>
        )}
        {history.length === 0 && !asking ? (
          <p className="py-10 text-center text-xs text-[var(--text-muted)]">
            Ask a stat question by typing or tapping the microphone icon.
          </p>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3 space-y-1.5"
            >
              <div className="text-xs font-semibold text-[var(--accent-amber)]">{item.question}</div>
              <p className="text-xs leading-relaxed text-[var(--text-primary)]">{item.answer}</p>
              <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                Grounded on live feed seq {item.basedOnSeq}
              </div>
            </div>
          ))
        )}
      </div>

      {error && (
        <div role="alert" className="mb-2 rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-3 py-2 text-xs text-[#FFB3B5]">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]"
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Who is the top scorer?"
          className="flex-1 min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
        />
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
          title={listening ? 'Stop listening' : 'Ask by voice'}
          className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border transition-colors ${
            listening
              ? 'border-[#E5484D] bg-[#E5484D]/20 text-[#FFB3B5]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-amber)] hover:text-[var(--text-primary)]'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
        </button>
        <button
          type="submit"
          disabled={asking}
          aria-label="Submit question"
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--accent-amber)] text-[#12100C] hover:bg-[#FFC94A] disabled:opacity-60 transition-colors"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
