import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { AuthHeading, AuthShell, authError, authLabel, authLink } from '../components/auth/AuthShell';

export default function ResetPassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const organizationAccount = location.pathname.startsWith('/organization-');
  const loginPath = organizationAccount ? '/organization-login' : '/login';
  const forgotPath = organizationAccount ? '/organization-forgot-password' : '/forgot-password';
  const [token] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', organizationAccount ? '/organization-reset-password' : '/reset-password');
  }, [token, organizationAccount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setStatus('error'); setMessage('Passwords do not match.'); return; }
    setStatus('loading');
    try {
      const res = await fetch(organizationAccount ? '/api/auth/organization-reset-password' : '/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (res.ok) { setStatus('success'); setTimeout(() => navigate(loginPath), 2000); }
      else { setStatus('error'); setMessage(data.error || 'Something went wrong.'); }
    } catch {
      setStatus('error');
      setMessage('Connection error. Please try again.');
    }
  };

  const panel = organizationAccount ? 'organization' : 'founder';

  if (!token) return (
    <AuthShell panel={panel}>
      <AuthHeading title="This reset link isn’t valid">
        It may have expired or already been used. <Link to={forgotPath} className={authLink}>Request a new one</Link>.
      </AuthHeading>
    </AuthShell>
  );

  return (
    <AuthShell panel={panel}>
      <AuthHeading title="Set a new password">Choose a password between 10 and 72 characters.</AuthHeading>
      {status === 'success' ? (
        <div role="status" className="flex gap-3 rounded-xl border border-positive-200 bg-positive-50 p-4 text-sm text-positive-800 dark:border-positive-800 dark:bg-positive-900/20 dark:text-positive-300">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          Password updated. Taking you to sign in…
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="new-password" className={authLabel}>New password</label>
            <div className="relative">
              <input
                id="new-password"
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={10}
                maxLength={72}
                autoComplete="new-password"
                aria-invalid={status === 'error'}
                aria-describedby={status === 'error' ? 'reset-password-error' : undefined}
                className="input-field py-3 pr-12"
                required
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide passwords' : 'Show passwords'}
                aria-pressed={show}
                className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-500 dark:text-ink-400 hover:text-ink-800 dark:hover:text-ink-200"
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="confirm-new-password" className={authLabel}>Confirm new password</label>
            <input
              id="confirm-new-password"
              type={show ? 'text' : 'password'}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={10}
              maxLength={72}
              autoComplete="new-password"
              aria-invalid={status === 'error'}
              aria-describedby={status === 'error' ? 'reset-password-error' : undefined}
              className="input-field py-3"
              required
            />
            {status === 'error' && <p id="reset-password-error" role="alert" className={authError}>{message}</p>}
          </div>
          <button
            type="submit"
            disabled={status === 'loading'}
            aria-label={status === 'loading' ? 'Updating password' : 'Update password'}
            className="btn-primary w-full py-3 text-base"
          >
            {status === 'loading' ? 'Updating…' : 'Update password'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
