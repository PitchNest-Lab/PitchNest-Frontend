import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Loader2,
  Eye,
  EyeOff,
  MailCheck,
  RefreshCw,
  CheckCircle,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { AuthDivider, AuthHeading, AuthShell, authAlert, authError, authLabel, authLink } from "../components/auth/AuthShell";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { cn } from "../lib/utils";
import { useAuth } from "../contexts/AuthContext";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { clearAuthSession } from "../lib/authStorage";
import { locationPath, rememberReturnTo, takeReturnTo } from "../lib/returnTo";
import Cookies from "js-cookie";

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

// ─── Email Not Verified Popup ───────────────────────────────────────────────
function EmailNotVerifiedPopup({
  email,
  onClose,
  onResendAndRedirect,
}: {
  email: string;
  onClose: () => void;
  onResendAndRedirect: () => Promise<void>;
}) {
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [timer, setTimer] = useState(0);

  const handleResend = async () => {
    setResending(true);
    await onResendAndRedirect();
    setResending(false);
    setResent(true);
    setTimer(60);
  };
  useEffect(() => {
    if (timer <= 0) {
      setResent(false);
      return;
    }

    const interval = setInterval(() => {
      setTimer((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [timer]);

  return (
    // Backdrop
    <motion.div
      key="backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
    >
      {/* Card — stop click propagation so clicking inside doesn't close */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
        className="w-full max-w-[420px] card rounded-3xl shadow-xl shadow-ink-200/50 dark:shadow-black/40 p-8 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Icon */}
        <div className="w-16 h-16 rounded-2xl bg-spot-50 dark:bg-spot-500/10 flex items-center justify-center mx-auto mb-5">
          <MailCheck className="text-spot-500" size={30} strokeWidth={1.5} />
        </div>

        {/* Text */}
        <h3 className="text-xl font-semibold text-ink-900 dark:text-ink-100 mb-2 tracking-tight">
          Verify your email first
        </h3>
        <p className="text-sm text-ink-500 dark:text-ink-400 leading-relaxed mb-1">
          We sent a verification link to
        </p>
        <p className="text-brand-500 font-bold text-sm mb-6">{email}</p>

        <p className="text-xs text-ink-500 dark:text-ink-400 leading-relaxed mb-7">
          Check your inbox (and spam folder) for the link. Click below to resend
          it and we'll take you straight to the verify screen.
        </p>

        {/* Resend + redirect CTA */}
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || resent}
          className="w-full flex items-center justify-center gap-2 py-3.5 btn-primary text-sm rounded-xl mb-3 disabled:opacity-60"
        >
          {resending ? (
            <>
              <Loader2 size={15} className="animate-spin" />
              Sending...
            </>
          ) : timer > 0 ? (
            <>
              <CheckCircle size={15} />
              Resend in {timer}s
            </>
          ) : (
            <>
              <RefreshCw size={15} />
              Resend verification email
            </>
          )}
        </button>

        {/* Dismiss */}
        <button
          type="button"
          onClick={onClose}
          className="w-full py-3 text-sm text-ink-500 dark:text-ink-400 hover:text-ink-900 dark:hover:text-ink-100 transition-colors"
        >
          I'll do it later
        </button>
      </motion.div>
    </motion.div>
  );
}

// ─── Login Page ──────────────────────────────────────────────────────────────
export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [serverError, setServerError] = useState("");

  // Unverified popup state
  const [showUnverifiedPopup, setShowUnverifiedPopup] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState("");

  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(window.location.search);
  const organizationInvite = params.get("organizationInvite") || "";
  const hasOrganizationInvite = Boolean(organizationInvite || Cookies.get("organizationInvite"));

  useEffect(() => {
    if (!/^[a-f0-9]{64}$/i.test(organizationInvite)) return;
    Cookies.set("organizationInvite", organizationInvite, {
      sameSite: "lax",
      secure: window.location.protocol === "https:",
      expires: 1,
    });
  }, [organizationInvite]);
  const referralCode = params.get("referralCode");
  useEffect(() => {
    if (!referralCode || !/^\d{1,18}$/.test(referralCode)) return;
    Cookies.set("code", referralCode, {
      sameSite: "lax",
      secure: window.location.protocol === "https:",
      expires: 7,
    });
  }, [referralCode]);
  



  // The page that sent the founder here (with its query, e.g. a discount code);
  // otherwise one remembered on the way (lib/returnTo: a link opened while
  // signed out); otherwise the dashboard. The sending page is remembered too,
  // so choosing "Join PitchNest" instead still ends on it after onboarding.
  const fromPath = locationPath(location.state?.from);
  useEffect(() => {
    if (fromPath) rememberReturnTo(fromPath);
  }, [fromPath]);
  const destination = () => {
    const remembered = takeReturnTo();
    return fromPath ?? remembered ?? "/dashboard";
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormValues) => {
    setIsSubmitting(true);
    setServerError("");
    try {
      // Clear only auth-related keys — preserve tour flags (pn_tour_*) so
      // returning users don't get re-shown the walkthrough on every login.
      clearAuthSession();
      localStorage.removeItem("pitchnest_onboarding_complete");
      localStorage.removeItem("pitchnest_startup_name");
      localStorage.removeItem("pitchnest_funding_stage");
      const joiningOrganization = Boolean(Cookies.get("organizationInvite"));
      await login(data.email, data.password, rememberMe);
      navigate(joiningOrganization ? "/my-programs" : destination(), { replace: true });
    } catch (error: any) {
      // Check if the error is about email not being verified
      if (
        error.message?.toLowerCase().includes("not verified") ||
        error.isEmailVerified === false
      ) {
        setUnverifiedEmail(data.email);
        setShowUnverifiedPopup(true);
      } else {
        setServerError(error.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Resend verification email then redirect to /verify
  const handleResendAndRedirect = async () => {
    try {
      await fetch("/api/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email: unverifiedEmail }),
        headers: {
          "Content-Type": "application/json",
        },
      });
      sessionStorage.setItem("verifyEmail", unverifiedEmail);
      navigate("/verify", { state: { email: unverifiedEmail } });
    } catch (error) {
      console.error("Failed to resend verification email:", error);
    }
  };
  return (
    <>
      {/* ── Google sign-in loading overlay ── */}
      <AnimatePresence>
        {googleLoading && (
          <motion.div
            key="google-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-white/80 dark:bg-ink-950/80 backdrop-blur-sm"
          >
            <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
            <p className="mt-4 text-sm font-semibold text-ink-600 dark:text-ink-400">Signing in with Google…</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Email not verified popup ── */}
      <AnimatePresence>
        {showUnverifiedPopup && (
          <EmailNotVerifiedPopup
            email={unverifiedEmail}
            onClose={() => setShowUnverifiedPopup(false)}
            onResendAndRedirect={handleResendAndRedirect}
          />
        )}
      </AnimatePresence>

      <AuthShell>
            <AuthHeading title="Welcome back">
              New to PitchNest?{" "}
              <Link to="/signup" className={authLink}>Create an account</Link>
            </AuthHeading>

            {hasOrganizationInvite && (
              <div className="mb-5 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-900 dark:border-brand-900/60 dark:bg-brand-950/30 dark:text-brand-200">
                Sign in with the email address that received the invitation. PitchNest will add this existing founder account to the organization and open My Programs.
              </div>
            )}

            <div className="space-y-4">
              {serverError && (
                <div id="login-server-error" role="alert" className={authAlert}>
                  {serverError}
                </div>
              )}

              <GoogleSignInButton
                text="signin_with"
                onCredential={async (credential) => {
                  setServerError("");
                  setGoogleLoading(true);
                  try {
                    // Clear only auth-related keys — preserve tour flags
                    clearAuthSession();
                    localStorage.removeItem("pitchnest_onboarding_complete");
                    localStorage.removeItem("pitchnest_startup_name");
                    localStorage.removeItem("pitchnest_funding_stage");
                    const joiningOrganization = Boolean(Cookies.get("organizationInvite"));
                    const data = await loginWithGoogle(credential, rememberMe);
                    // New Google users go through onboarding first (the server
                    // says so), which then sends them on; everyone else goes
                    // straight to their page, not the server's default.
                    navigate(data?.redirectTo === "/onboarding" ? "/onboarding" : joiningOrganization ? "/my-programs" : destination(), { replace: true });
                  } catch (error: any) {
                    setServerError(error.message || "Google sign-in failed.");
                  } finally {
                    setGoogleLoading(false);
                  }
                }}
                onError={(message) => setServerError(message)}
              />
            </div>

            <AuthDivider />

            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
              <div>
                <label htmlFor="login-email" className={authLabel}>Email</label>
                <input
                  {...register("email")}
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "login-email-error" : serverError ? "login-server-error" : undefined}
                  placeholder="you@company.com"
                  className="input-field py-3"
                />
                {errors.email && (
                  <p id="login-email-error" role="alert" className={authError}>
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="login-password" className={authLabel}>Password</label>
                  <Link to="/forgot-password" className={cn(authLink, "text-sm")}>
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    {...register("password")}
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? "login-password-error" : serverError ? "login-server-error" : undefined}
                    className="input-field py-3 pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-500 dark:text-ink-400 transition-colors hover:text-ink-800 dark:hover:text-ink-200"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {errors.password && (
                  <p id="login-password-error" role="alert" className={authError}>
                    {errors.password.message}
                  </p>
                )}
              </div>

              <label className="flex w-fit cursor-pointer select-none items-center gap-2.5 text-sm text-ink-700 dark:text-ink-300">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 cursor-pointer accent-brand-600"
                />
                Keep me signed in
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                aria-label={isSubmitting ? "Signing in" : "Sign in"}
                className="btn-primary w-full py-3 text-base"
              >
                {isSubmitting ? (
                  <><Loader2 className="animate-spin" size={18} aria-hidden="true" /><span className="sr-only">Signing in</span></>
                ) : (
                  "Sign in"
                )}
              </button>
            </form>

            <p className="mt-6 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
              By signing in, including with Google, you agree to PitchNest's{" "}
              <Link to="/terms" className={authLink}>Terms of Service</Link> and{" "}
              <Link to="/privacy" className={authLink}>Privacy Policy</Link>.
            </p>
      </AuthShell>
    </>
  );
}
