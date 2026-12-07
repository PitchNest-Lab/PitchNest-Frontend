import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { locationPath, rememberReturnTo } from '../lib/returnTo';

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Inside AppLayout: show a small spinner in the content area, not a full screen. */
  inline?: boolean;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, inline = false }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading && inline) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Checking your session">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-brand-500 dark:border-ink-800 dark:border-t-brand-400" />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ink-50 dark:bg-ink-950">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-bold text-ink-400 uppercase tracking-[0.12em]">Authenticating...</p>
        </div>
      </div>
    );
  }

  if (!isLoading && !user) {
    // Remembered beyond the login page, so signing up (and verifying, and
    // onboarding) also ends on the page that was opened.
    rememberReturnTo(locationPath(location));
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user?.accountType === "organization") {
    return <Navigate to="/organization" replace />;
  }

  return <>{children}</>;
};
