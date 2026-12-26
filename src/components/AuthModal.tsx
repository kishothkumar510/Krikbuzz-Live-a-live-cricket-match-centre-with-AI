import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../utils/api';
import type { PublicUser } from '../shared/types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (token: string, user: PublicUser) => void;
}

type AuthTab = 'login' | 'signup' | 'admin-setup';

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    api
      .adminStatus()
      .then((res) => setAdminConfigured(res.configured))
      .catch(() => setAdminConfigured(true));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'login') {
        const res = await api.login(email, password);
        onSuccess(res.token, res.user);
      } else if (tab === 'signup') {
        const res = await api.signup(email, password, name);
        onSuccess(res.token, res.user);
      } else {
        const res = await api.claimAdmin(password, name || 'Match Admin');
        onSuccess(res.token, res.user);
      }
      setPassword('');
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-dialog-title" className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {tab === 'login' ? 'Sign in to Krikbuzz' : tab === 'signup' ? 'Create fan account' : 'Set up match admin'}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {tab === 'admin-setup'
                ? 'One-time setup for admin@krikbuzz.live to control the live simulator.'
                : 'Predict overs, climb the leaderboard, and join live match chat.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex gap-1 rounded-lg bg-[var(--bg-surface-elevated)] p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            onClick={() => { setTab('login'); setError(null); }}
            className={`flex-1 min-h-[38px] rounded-md text-xs font-medium transition-colors ${
              tab === 'login'
                ? 'bg-[var(--accent-amber)] text-[#12100C]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'signup'}
            onClick={() => { setTab('signup'); setError(null); }}
            className={`flex-1 min-h-[38px] rounded-md text-xs font-medium transition-colors ${
              tab === 'signup'
                ? 'bg-[var(--accent-amber)] text-[#12100C]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Sign up
          </button>
          {!adminConfigured && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'admin-setup'}
              onClick={() => { setTab('admin-setup'); setError(null); }}
              className={`flex-1 min-h-[38px] rounded-md text-xs font-medium transition-colors ${
                tab === 'admin-setup'
                  ? 'bg-[var(--accent-amber)] text-[#12100C]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Claim admin
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {(tab === 'signup' || tab === 'admin-setup') && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                {tab === 'admin-setup' ? 'Admin display name' : 'Your name'}
              </label>
              <input
                id="auth-name"
                type="text"
                required={tab === 'signup'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tab === 'admin-setup' ? 'Match Admin' : 'e.g. Arjun K.'}
                className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>
          )}

          {tab !== 'admin-setup' && (
            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="fan@example.com"
                className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={tab === 'admin-setup' ? 8 : tab === 'signup' ? 6 : 1}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tab === 'admin-setup' ? 'Minimum 8 characters' : tab === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
              className="w-full min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-3.5 py-2.5 text-xs text-[#FFB3B5]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] rounded-lg bg-[var(--accent-amber)] px-4 py-2.5 text-sm font-semibold text-[#12100C] hover:bg-[#FFC94A] disabled:opacity-60 transition-colors"
          >
            {loading
              ? 'Please wait...'
              : tab === 'login'
                ? 'Sign in'
                : tab === 'signup'
                  ? 'Create account'
                  : 'Claim admin access'}
          </button>
        </form>
      </div>
    </div>
  );
}
