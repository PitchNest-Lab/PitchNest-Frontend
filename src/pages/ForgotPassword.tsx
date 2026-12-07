import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { AuthHeading, AuthShell, authError, authLabel } from '../components/auth/AuthShell';

export default function ForgotPassword() {
  const location = useLocation();
  const organizationAccount = location.pathname.startsWith('/organization-');
  const loginPath = organizationAccount ? '/organization-login' : '/login';
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    try {
      const res = await fetch(organizationAccount ? '/api/auth/organization-forgot-password' : '/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      setStatus(res.ok ? 'success' : 'error');
      setMessage(data.message || data.error || '');
    } catch {
      setStatus('error');
      setMessage('Connection error. Please try again.');
    }
  };

  return (
    <AuthShell panel={organizationAccount ? 'organization' : 'founder'}>
      <Link to={loginPath} className="mb-8 inline-flex w-fit items-center gap-2 text-sm font-medium text-ink-600 hover:text-ink-950 dark:text-ink-400 dark:hover:text-ink-50">
        <ArrowLeft size={15} aria-hidden="true" /> Back to sign in
      </Link>
      <AuthHeading title={organizationAccount ? 'Recover organization access' : 'Reset your password'}>
        Enter your email and we’ll send a reset link if an account is eligible.
      </AuthHeading>
      {status === 'success' ? (
        <div role="status" className="flex gap-3 rounded-xl border border-positive-200 bg-positive-50 p-4 text-sm leading-relaxed text-positive-800 dark:border-positive-800 dark:bg-positive-900/20 dark:text-positive-300">
          <MailCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{message || 'Check your inbox for the reset link.'}</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="forgot-password-email" className={authLabel}>Email</label>
            <input
              id="forgot-password-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              aria-invalid={status === 'error'}
              aria-describedby={status === 'error' ? 'forgot-password-error' : undefined}
              className="input-field py-3"
              required
            />
            {status === 'error' && <p id="forgot-password-error" role="alert" className={authError}>{message}</p>}
          </div>
          <button
            type="submit"
            disabled={status === 'loading'}
            aria-label={status === 'loading' ? 'Sending reset link' : 'Send reset link'}
            className="btn-primary w-full py-3 text-base"
          >
            {status === 'loading' ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
