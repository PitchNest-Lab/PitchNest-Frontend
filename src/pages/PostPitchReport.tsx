import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import LegacyPostPitchReport from './LegacyPostPitchReport';
import EvaluationV2Report from '../components/report-v2/EvaluationV2Report';
import SaveFailureBanner from '../components/report-v2/SaveFailureBanner';

type SessionRecord = Record<string, any>;

export default function PostPitchReport() {
  const { authFetch } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const sessionId = searchParams.get('session')?.trim() ?? '';
  const persistenceFailed = Boolean((location.state as { session?: SessionRecord } | null)?.session?.persistence_failed);
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [loading, setLoading] = useState(Boolean(sessionId));
  const [error, setError] = useState<'not_found' | 'load_failed' | null>(null);
  const [attempt, setAttempt] = useState(0);

  const loadSession = useCallback(async (signal?: AbortSignal) => {
    if (!sessionId) {
      setLoading(false);
      setSession(null);
      setError('not_found');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await authFetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        cache: 'no-store',
        signal,
        headers: { Accept: 'application/json' },
      });
      if (response.status === 404) {
        setSession(null);
        setError('not_found');
        return;
      }
      if (!response.ok) throw new Error(`Session request failed (${response.status})`);
      const result = await response.json();
      if (!result || String(result.id) !== sessionId) {
        setSession(null);
        setError('not_found');
        return;
      }
      setSession(result);
    } catch {
      if (!signal?.aborted) setError('load_failed');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [authFetch, sessionId]);

  useEffect(() => {
    const controller = new AbortController();
    void loadSession(controller.signal);
    return () => controller.abort();
  }, [loadSession, attempt]);

  if (!sessionId) {
    return <>{persistenceFailed && <SaveFailureBanner />}<ReportRouteState title={persistenceFailed ? 'Session is still being saved' : 'Pitch report unavailable'} message={persistenceFailed ? 'The run checkpoint is being retried automatically. Open My Pitches after the saved session is available.' : 'Open a saved session from My Pitches to view its report.'} /></>;
  }
  if (loading && !session) {
    return <ReportRouteState title="Loading your saved session" message="Retrieving the report for this session." busy />;
  }
  if (error || !session) {
    return (
      <>{persistenceFailed && <SaveFailureBanner />}<ReportRouteState
        title={error === 'not_found' ? 'Pitch report not found' : 'Could not load this pitch report'}
        message={error === 'not_found'
          ? 'This saved session could not be found or is no longer available.'
          : 'Your saved report could not be reached. Check your connection and try again.'}
        action={error === 'load_failed' ? <button type="button" onClick={() => setAttempt((value) => value + 1)} className="rounded-xl bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700">Try again</button> : undefined}
      /></>
    );
  }

  const version = String(session.assessment_version ?? session.evaluation_report?.assessmentVersion ?? '').toLowerCase();
  if (version.startsWith('v2')) {
    return <EvaluationV2Report session={session} persistenceFailed={persistenceFailed} />;
  }

  // v1 is "earlier" only once this founder's new pitches are scored with v2;
  // until then (v2 off or shadow) a fresh v1 report is the current scoring.
  const v2IsCurrent = String(session.current_assessment_version ?? '').toLowerCase().startsWith('v2');
  return (
    <>
      {v2IsCurrent && (
        <div className="mx-auto mt-5 max-w-6xl rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="note">
          Scored with an earlier version of PitchNest (v1). These scores aren’t comparable with newer reports.
        </div>
      )}
      <LegacyPostPitchReport session={session} persistenceFailed={persistenceFailed} />
    </>
  );
}
function ReportRouteState({ title, message, busy = false, action }: { title: string; message: string; busy?: boolean; action?: React.ReactNode }) {
  return (
    <main className="mx-auto my-16 max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-950" aria-live={busy ? 'polite' : undefined}>
      {busy && <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-sky-500 border-r-transparent" aria-hidden="true" />}
      <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{title}</h1>
      <p className="mt-3 text-slate-600 dark:text-zinc-300">{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </main>
  );
}
