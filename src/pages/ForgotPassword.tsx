import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Mail, ArrowLeft } from 'lucide-react';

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
    <div className="min-h-screen flex items-center justify-center bg-ink-50 dark:bg-ink-950 px-4">
      <div className="w-full max-w-md bg-white dark:bg-ink-900 rounded-2xl shadow-lg p-8 border border-ink-100 dark:border-ink-800">
        <Link to={loginPath} className="inline-flex items-center gap-2 text-sm text-ink-500 hover:text-ink-900 dark:hover:text-white mb-6">
          <ArrowLeft size={14} /> Back to login
        </Link>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-brand-500 rounded-xl flex items-center justify-center">
            <Mail className="text-white w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink-900 dark:text-white">{organizationAccount ? 'Recover organization access' : 'Forgot password?'}</h1>
            <p className="text-sm text-ink-500">We'll send a reset link to your email if an account is eligible.</p>
          </div>
        </div>
        {status === 'success' ? (
          <div role="status" className="p-4 bg-positive-50 dark:bg-positive-900/20 border border-positive-200 dark:border-positive-800 rounded-xl text-sm text-positive-700 dark:text-positive-400">{message}</div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label htmlFor="forgot-password-email" className="sr-only">Email address</label>
            <input id="forgot-password-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Your email address"
              autoComplete="email" aria-invalid={status === 'error'} aria-describedby={status === 'error' ? 'forgot-password-error' : undefined}
              className="w-full px-4 py-3 bg-ink-50 dark:bg-ink-800 border border-ink-200 dark:border-ink-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:text-white" required />
            {status === 'error' && <p id="forgot-password-error" role="alert" className="text-sm text-clay-500">{message}</p>}
            <button type="submit" disabled={status === 'loading'}
              aria-label={status === 'loading' ? 'Sending reset link' : 'Send reset link'}
              className="w-full py-3 bg-brand-500 hover:bg-brand-600 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50">
              {status === 'loading' ? 'Sending...' : 'Send reset link'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
