import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  Loader2,
  Eye,
  EyeOff,
  MailCheck,
  RefreshCw,
  CheckCircle,
} from "lucide-react";
import { AuthDivider, AuthHeading, AuthShell, authAlert, authError, authLabel, authLink } from "../components/auth/AuthShell";
import { motion, AnimatePresence } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { cn } from "../lib/utils";
import { useAuth } from "../contexts/AuthContext";
import { clearAuthSession } from "../lib/authStorage";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { locationPath, rememberReturnTo, takeReturnTo } from "../lib/returnTo";
import Cookies from "js-cookie";

const signupSchema = z
  .object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    email: z.string().email("Invalid email address"),
    password: z.string().min(10, "Password must be at least 10 characters").max(72),
    confirmPassword: z
      .string()
      .min(10, "Confirm password must be at least 10 characters")
      .max(72),
    role: z.enum(["Founder", "Investor", "Advisor"]),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

type SignupFormValues = z.infer<typeof signupSchema>;

// ─── Reusable Email Not Verified Popup ──────────────────────────────────────
function EmailNotVerifiedPopup({
  email,
  onClose,
  onResend,
}: {
  email: string;
  onClose: () => void;
  onResend: () => Promise<void>;
}) {
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [timer, setTimer] = useState(0);

  const handleResend = async () => {
    setResending(true);
    await onResend();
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
    <motion.div
      key="backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
        className="w-full max-w-105 card rounded-3xl shadow-xl shadow-ink-200/50 dark:shadow-black/40 p-8 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Icon */}
        <div className="w-16 h-16 rounded-2xl bg-spot-50 dark:bg-spot-500/10 flex items-center justify-center mx-auto mb-5">
          <MailCheck className="text-spot-500" size={30} strokeWidth={1.5} />
        </div>

        <h3 className="text-xl font-semibold text-ink-900 dark:text-ink-100 mb-2 tracking-tight">
          Account already exists
        </h3>
        <p className="text-sm text-ink-500 dark:text-ink-400 leading-relaxed mb-1">
          This email is registered but not verified yet
        </p>
        <p className="text-brand-500 font-bold text-sm mb-6">{email}</p>

        <p className="text-xs text-ink-500 dark:text-ink-400 leading-relaxed mb-7">
          Check your inbox for the original link, or click below to get a fresh
          one and verify your account.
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

        {/* Go to login instead */}
        <Link
          to="/login"
          className="w-full flex items-center justify-center py-3 text-sm text-ink-500 dark:text-ink-400 hover:text-brand-500 dark:hover:text-brand-400 font-semibold transition-colors"
          onClick={onClose}
        >
          Already verified? Log in instead
        </Link>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 text-xs text-ink-400 dark:text-ink-600 hover:text-ink-500 transition-colors mt-1"
        >
          Dismiss
        </button>
      </motion.div>
    </motion.div>
  );
}

// ─── Signup Page ─────────────────────────────────────────────────────────────
export default function SignupPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [serverError, setServerError] = useState("");

  // Unverified popup state
  const [showUnverifiedPopup, setShowUnverifiedPopup] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState("");

  const { signup, loginWithGoogle, user, isLoading: authLoading, authFetch } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // A page that sent the visitor here is where they land after verifying and
  // onboarding (lib/returnTo); a link opened while signed out is already kept.
  const fromPath = locationPath(location.state?.from);
  useEffect(() => {
    if (fromPath) rememberReturnTo(fromPath);
  }, [fromPath]);

  const params = new URLSearchParams(window.location.search);

  const organizationInvite = params.get("organizationInvite") || "";

  useEffect(() => {
    if (!/^[a-f0-9]{64}$/i.test(organizationInvite)) return;
    Cookies.set("organizationInvite", organizationInvite, {
      sameSite: "lax",
      secure: window.location.protocol === "https:",
      expires: 1,
    });
  }, [organizationInvite]);

  useEffect(() => {
    if (authLoading || user?.accountType !== "user" || !/^[a-f0-9]{64}$/i.test(organizationInvite)) return;
    let cancelled = false;
    void authFetch("/api/auth/organization-invite/accept-founder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationInviteToken: organizationInvite }),
    }).then(async (response) => {
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Could not accept this organization invitation.");
      if (cancelled) return;
      Cookies.remove("organizationInvite");
      navigate("/my-programs", { replace: true });
    }).catch((error) => {
      if (!cancelled) {
        setServerError(error instanceof Error ? error.message : "Could not accept this organization invitation.");
      }
    });
    return () => { cancelled = true; };
  }, [authLoading, authFetch, navigate, organizationInvite, user?.accountType, user?.id]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { role: "Founder" },
  });

  const onSubmit = async (data: SignupFormValues) => {
    setIsSubmitting(true);
    setServerError("");
    try {
      // Clear only auth-related keys — preserve tour flags (pn_tour_*)
      clearAuthSession();
      localStorage.removeItem("pitchnest_onboarding_complete");
      localStorage.removeItem("pitchnest_startup_name");
      localStorage.removeItem("pitchnest_funding_stage");

      await signup(data.name, data.email, data.password, data.role);

      // Persist the email (like the login flow does) so the /verify OTP path
      // still knows which account to check even after a hard refresh — the
      // scoped verify-email-otp endpoint needs it. Then route to the verify
      // screen so the founder can enter the code / click the email link.
      sessionStorage.setItem("verifyEmail", data.email);
      navigate("/verify", { state: { email: data.email } });
    } catch (error: any) {
      // Already registered but email not verified → show popup
      if (error.message?.toLowerCase().includes("not verified")) {
        setUnverifiedEmail(data.email);
        setShowUnverifiedPopup(true);
      } else {
        setServerError(error.message || "Signup failed");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Resend then redirect to /verify
  const handleResend = async (email: string) => {
    await fetch("/api/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
      headers: {
        "Content-Type": "application/json",
      },
    });
  };

  return (
    <>
      {/* ── Google sign-up loading overlay ── */}
      <AnimatePresence>
        {googleLoading && (
          <motion.div
            key="google-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-60 flex flex-col items-center justify-center bg-white/80 dark:bg-ink-950/80 backdrop-blur-sm"
          >
            <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
            <p className="mt-4 text-sm font-semibold text-ink-600 dark:text-ink-400">
              Signing up with Google…
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Unverified popup ── */}
      <AnimatePresence>
        {showUnverifiedPopup && (
          <EmailNotVerifiedPopup
            email={unverifiedEmail}
            onClose={() => setShowUnverifiedPopup(false)}
            onResend={() => handleResend(unverifiedEmail)}
          />
        )}
      </AnimatePresence>

      <AuthShell>
            <AuthHeading title="Create your account">
              Already on PitchNest?{" "}
              <Link to="/login" className={authLink}>Sign in</Link>
            </AuthHeading>

            <div className="space-y-4">
              {organizationInvite && (
                <div className="rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-xs leading-relaxed text-brand-900 dark:border-brand-900/60 dark:bg-brand-950/30 dark:text-brand-200">
                  You are joining an organization program. After you verify your email,
                  submit the organization’s forms and choose whether a pitch session belongs
                  to that program. PitchNest transcripts, saved decks, and recordings are not
                  automatically shared with the organization.
                  <Link to={`/login?organizationInvite=${encodeURIComponent(organizationInvite)}`} className="mt-2 block font-bold text-brand-700 underline dark:text-brand-300">Already have a PitchNest account? Sign in to join.</Link>
                </div>
              )}
              {serverError && (
                <div id="signup-server-error" role="alert" className={cn(authAlert, "flex items-center justify-between gap-3")}>
                  <span>{serverError}</span>
                  {(serverError.toLowerCase().includes("log in") || serverError.toLowerCase().includes("already exists")) && (
                    <Link
                      to="/login"
                      className="shrink-0 rounded-lg bg-clay-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-clay-700"
                    >
                      Sign in
                    </Link>
                  )}
                </div>
              )}

              <GoogleSignInButton
                text="signup_with"
                onCredential={async (credential) => {
                  setServerError("");
                  setGoogleLoading(true);
                  try {
                    // Clear only auth-related keys — preserve tour flags
                    clearAuthSession();
                    localStorage.removeItem("pitchnest_onboarding_complete");
                    localStorage.removeItem("pitchnest_startup_name");
                    localStorage.removeItem("pitchnest_funding_stage");
                    const data = await loginWithGoogle(credential);
                    // New Google users go through onboarding first (the server
                    // says so), which then sends them on; an existing account
                    // goes straight to the page it came for, else the dashboard.
                    navigate(data?.redirectTo === "/onboarding"
                      ? "/onboarding"
                      : organizationInvite ? "/my-programs" : (takeReturnTo() ?? "/dashboard"), { replace: true });
                  } catch (error: any) {
                    setServerError(error.message || "Google sign-up failed.");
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
                <label htmlFor="signup-name" className={authLabel}>Full name</label>
                <input
                  {...register("name")}
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "signup-name-error" : serverError ? "signup-server-error" : undefined}
                  className="input-field py-3"
                />
                {errors.name && (
                  <p id="signup-name-error" role="alert" className={authError}>
                    {errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="signup-email" className={authLabel}>Email</label>
                <input
                  {...register("email")}
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "signup-email-error" : serverError ? "signup-server-error" : undefined}
                  placeholder="you@company.com"
                  className="input-field py-3"
                />
                {errors.email && (
                  <p id="signup-email-error" role="alert" className={authError}>
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="signup-password" className={authLabel}>Password</label>
                  <div className="relative">
                    <input
                      {...register("password")}
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? "signup-password-error" : undefined}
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
                    <p id="signup-password-error" role="alert" className={authError}>
                      {errors.password.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="signup-confirm-password" className={authLabel}>Confirm password</label>
                  <div className="relative">
                    <input
                      {...register("confirmPassword")}
                      id="signup-confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      aria-invalid={Boolean(errors.confirmPassword)}
                      aria-describedby={errors.confirmPassword ? "signup-confirm-password-error" : undefined}
                      className="input-field py-3 pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? "Hide confirmed password" : "Show confirmed password"}
                      aria-pressed={showConfirmPassword}
                      className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-500 dark:text-ink-400 transition-colors hover:text-ink-800 dark:hover:text-ink-200"
                    >
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {errors.confirmPassword && (
                    <p id="signup-confirm-password-error" role="alert" className={authError}>
                      {errors.confirmPassword.message}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="signup-role" className={authLabel}>I am a…</label>
                <div className="relative">
                  <select
                    {...register("role")}
                    id="signup-role"
                    className="input-field cursor-pointer appearance-none py-3 pr-10"
                  >
                    <option value="Founder">Founder</option>
                    <option value="Investor">Investor</option>
                    <option value="Advisor">Advisor</option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-500 dark:text-ink-400"
                    size={16}
                    aria-hidden="true"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                aria-label={isSubmitting ? "Creating account" : "Sign up"}
                className="btn-primary w-full py-3 text-base"
              >
                {isSubmitting ? (
                  <><Loader2 className="animate-spin" size={18} aria-hidden="true" /><span className="sr-only">Creating account</span></>
                ) : (
                  "Create account"
                )}
              </button>
            </form>

            <p className="mt-6 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
              By signing up, including with Google, you agree to PitchNest's{" "}
              <Link to="/terms" className={authLink}>Terms of Service</Link> and{" "}
              <Link to="/privacy" className={authLink}>Privacy Policy</Link>.
            </p>
      </AuthShell>
    </>
  );
}
