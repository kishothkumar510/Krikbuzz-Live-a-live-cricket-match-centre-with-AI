import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage, PublicUser } from '../shared/types';
import { api, ApiError } from '../utils/api';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onMessageSent: (msg: ChatMessage) => void;
  onRequireAuth: () => void;
}

export function ChatPanel({
  matchId,
  messages,
  user,
  token,
  onMessageSent,
  onRequireAuth,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ message: string; kind: 'moderation' | 'rate' | 'generic' } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      const res = await api.sendChat(matchId, trimmed, token);
      onMessageSent(res.message);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422 || err.moderated) {
          setError({ message: err.message, kind: 'moderation' });
        } else if (err.status === 429) {
          setError({ message: err.message, kind: 'rate' });
        } else {
          setError({ message: err.message, kind: 'generic' });
        }
      } else {
        setError({ message: 'Failed to send message. Please try again.', kind: 'generic' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[420px]">
      <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Fan chat</h3>
        <span className="text-[11px] text-[var(--text-muted)]">5 msgs / 10s · AI moderated</span>
      </div>

      <div className="feed-scroll flex-1 overflow-y-auto py-3 space-y-3 pr-1" aria-live="polite">
        {messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            No messages yet. Start the match conversation.
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = user && msg.userId === user.id;
            return (
              <div key={msg.id} className="space-y-0.5">
                <div className="flex items-baseline gap-2 text-[11px]">
                  <span className={`font-semibold ${isMine ? 'text-[var(--accent-amber)]' : 'text-[var(--text-primary)]'}`}>
                    {msg.userName}
                  </span>
                  {msg.role === 'admin' && (
                    <span className="text-[var(--accent-amber)]">Admin</span>
                  )}
                  <span className="font-mono-num text-[var(--text-muted)]">
                    {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-sm leading-snug text-[var(--text-secondary)] break-words">
                  {msg.text}
                </p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mb-2 rounded-lg border px-3 py-2 text-xs ${
            error.kind === 'moderation'
              ? 'border-[#E5484D]/50 bg-[#E5484D]/12 text-[#FFB3B5]'
              : 'border-[var(--border-amber)] bg-[var(--accent-amber)]/10 text-[var(--accent-amber)]'
          }`}
        >
          {error.message}
        </div>
      )}

      <form onSubmit={handleSend} className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
        <label htmlFor="fan-chat-input" className="sr-only">
          Send a chat message
        </label>
        <input
          id="fan-chat-input"
          type="text"
          maxLength={280}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Write a message...' : 'Sign in to join fan chat...'}
          className="flex-1 min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send message"
          className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--accent-amber)] text-[#12100C] hover:bg-[#FFC94A] disabled:opacity-60 transition-colors"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
