import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Loader2,
  Eye,
  EyeOff,
  MailCheck,
  RefreshCw,
  CheckCircle,
} from "lucide-react";
import { AuthDivider, AuthHeading, AuthShell, authAlert, authError, authLabel, authLink } from "../../../components/auth/AuthShell";
import { motion, AnimatePresence } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { cn } from "../../../lib/utils";
import { useAuth } from "../../../contexts/AuthContext";
import { clearAuthSession } from "../../../lib/authStorage";
import { GoogleSignInButton } from "../../../components/GoogleSignInButton";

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
          className="w-full py-3 text-sm text-ink-500 dark:text-ink-400 hover:text-ink-600 dark:hover:text-ink-300 transition-colors"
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

  const { orgLogin, orgLoginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const from = "/organization";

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
      await orgLogin(data.email, data.password, rememberMe);
      navigate(from, { replace: true });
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

  const onGoogleCredential = async (credential: string) => {
    setGoogleLoading(true);
    setServerError("");
    try {
      clearAuthSession();
      await orgLoginWithGoogle(credential, rememberMe);
      navigate(from, { replace: true });
    } catch (error: any) {
      setServerError(error.message || "Organization Google sign-in failed.");
    } finally {
      setGoogleLoading(false);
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

      <AuthShell panel="organization">
            <AuthHeading title="Organization sign in">
              Workspaces are set up by PitchNest; there is no public organization signup. Owners can use Google with the
              email registered to their workspace, or set a password with Forgot password. Invited staff should use their
              invitation email. Founders, use the{" "}
              <Link to="/login" className={authLink}>founder sign in</Link>.
            </AuthHeading>

            <div>
              <GoogleSignInButton
                text="signin_with"
                onCredential={onGoogleCredential}
                onError={setServerError}
              />
              <p className="mt-2 text-xs text-ink-500 dark:text-ink-400">
                Google sign-in works only for an active organization staff email.
              </p>
            </div>

            <AuthDivider />

            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
              {serverError && (
                <div id="org-login-server-error" role="alert" className={authAlert}>
                  {serverError}
                </div>
              )}

              <div>
                <label htmlFor="org-login-email" className={authLabel}>Organization email</label>
                <input
                  {...register("email")}
                  id="org-login-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "org-login-email-error" : serverError ? "org-login-server-error" : undefined}
                  className="input-field py-3"
                />
                {errors.email && (
                  <p id="org-login-email-error" role="alert" className={authError}>
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="org-login-password" className={authLabel}>Password</label>
                  <Link to="/organization-forgot-password" className={cn(authLink, "text-sm")}>
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <input
                    {...register("password")}
                    id="org-login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? "org-login-password-error" : serverError ? "org-login-server-error" : undefined}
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
                  <p id="org-login-password-error" role="alert" className={authError}>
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
                disabled={isSubmitting || googleLoading}
                aria-label={isSubmitting ? "Signing in" : "Sign in as organization"}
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
              By signing in, you agree to PitchNest's{" "}
              <Link to="/terms" className={authLink}>Terms of Service</Link> and{" "}
              <Link to="/privacy" className={authLink}>Privacy Policy</Link>.
            </p>
      </AuthShell>
    </>
  );
}
