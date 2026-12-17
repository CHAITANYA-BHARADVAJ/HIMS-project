import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowUpRight, RefreshCw, AlertCircle, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function CentralAuthRequired() {
  const {
    centralLoginUrl,
    sessionError,
    didFailVerification,
    signedOutLocally,
    retrySession,
  } = useAuth();

  const shouldAutoRedirect = Boolean(
    centralLoginUrl && !didFailVerification && !signedOutLocally
  );

  useEffect(() => {
    if (shouldAutoRedirect && typeof window !== 'undefined') {
      window.location.replace(centralLoginUrl);
    }
  }, [shouldAutoRedirect, centralLoginUrl]);

  const title = signedOutLocally
    ? 'Signed out of Billing'
    : didFailVerification
    ? 'Session unavailable'
    : shouldAutoRedirect
    ? 'Redirecting to login…'
    : 'Sign-in required';

  const description = signedOutLocally
    ? 'Your local Billing session has been cleared. Sign in again from the main HIMS portal when ready.'
    : shouldAutoRedirect
    ? 'Taking you to the central login screen so you can authenticate and return straight to Billing.'
    : 'Billing & Finance requires an active HIMS staff session. Please sign in and open Billing from your portal.';

  return (
    <main className="min-h-screen bg-[var(--surface-canvas)] flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-teal-700 flex items-center justify-center flex-shrink-0">
            {didFailVerification ? (
              <AlertCircle className="w-5 h-5 text-amber-700" aria-hidden="true" />
            ) : signedOutLocally ? (
              <Lock className="w-5 h-5 text-teal-700" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-teal-700" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-teal-700">
              PCT-HIMS Billing
            </p>
            <h1 className="text-lg font-semibold text-slate-900 mt-0.5 leading-snug">
              {title}
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">{description}</p>

        {sessionError && (
          <div
            role="alert"
            className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 font-medium"
          >
            {sessionError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          {centralLoginUrl ? (
            <a
              href={centralLoginUrl}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <span>Go to Central Login</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </a>
          ) : (
            <Link
              to="/staff-login"
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <span>Go to Staff Login</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          )}

          <button
            type="button"
            onClick={retrySession}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 border-t border-slate-100 pt-4 leading-relaxed">
          Patient payment and receipt links (<span className="font-mono">/pay/:id</span>) remain accessible directly without login.
        </p>
      </section>
    </main>
  );
}
