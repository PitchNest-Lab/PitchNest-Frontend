import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Eye, EyeOff } from 'lucide-react';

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

  if (!token) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-ink-500">Invalid reset link. <Link to={forgotPath} className="text-brand-500 underline">Request a new one.</Link></p>
    </div>
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-50 dark:bg-ink-950 px-4">
      <div className="w-full max-w-md bg-white dark:bg-ink-900 rounded-2xl shadow-lg p-8 border border-ink-100 dark:border-ink-800">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-brand-500 rounded-xl flex items-center justify-center">
            <Lock className="text-white w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink-900 dark:text-white">Set new password</h1>
            <p className="text-sm text-ink-500">Choose a password between 10 and 72 characters.</p>
          </div>
        </div>
        {status === 'success' ? (
          <div role="status" className="p-4 bg-positive-50 dark:bg-positive-900/20 border border-positive-200 dark:border-positive-800 rounded-xl text-sm text-positive-700 dark:text-positive-400">
            Password updated! Redirecting to login...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label htmlFor="new-password" className="sr-only">New password</label>
            <div className="relative">
              <input id="new-password" type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)}
                placeholder="New password" minLength={10} maxLength={72}
                autoComplete="new-password" aria-invalid={status === 'error'} aria-describedby={status === 'error' ? 'reset-password-error' : undefined}
                className="w-full px-4 py-3 bg-ink-50 dark:bg-ink-800 border border-ink-200 dark:border-ink-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:text-white pr-10" required />
              <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide passwords' : 'Show passwords'} aria-pressed={show} className="absolute right-3 top-3 text-ink-400">
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <label htmlFor="confirm-new-password" className="sr-only">Confirm new password</label>
            <input id="confirm-new-password" type={show ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)}
              placeholder="Confirm new password" minLength={10} maxLength={72}
              autoComplete="new-password" aria-invalid={status === 'error'} aria-describedby={status === 'error' ? 'reset-password-error' : undefined}
              className="w-full px-4 py-3 bg-ink-50 dark:bg-ink-800 border border-ink-200 dark:border-ink-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:text-white" required />
            {status === 'error' && <p id="reset-password-error" role="alert" className="text-sm text-clay-500">{message}</p>}
            <button type="submit" disabled={status === 'loading'}
              aria-label={status === 'loading' ? 'Updating password' : 'Update password'}
              className="w-full py-3 bg-brand-500 hover:bg-brand-600 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50">
              {status === 'loading' ? 'Updating...' : 'Update password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
