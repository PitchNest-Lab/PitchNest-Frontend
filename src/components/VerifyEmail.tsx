import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Mail,
  RefreshCw,
  Clock,
  CheckCircle,
  Loader2,
  XCircle,
} from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { AuthHeading, AuthShell, authError, authLabel, authLink } from "./auth/AuthShell";
import { cn } from "../lib/utils";
import {
  forgetSignupTicket,
  getAuthToken,
  getSignupTicket,
  getStoredUser,
  storeAuthSession,
  updateStoredUser,
} from "../lib/authStorage";
import { takeReturnTo } from "../lib/returnTo";

/**
 * Where a verified account goes: onboarding first when the server says so
 * (it then sends them on); otherwise the page they came for (lib/returnTo),
 * else the server's default.
 */
function afterVerification(redirectTo: unknown): string {
  if (typeof redirectTo !== "string" || !redirectTo || redirectTo === "/onboarding") return "/onboarding";
  return takeReturnTo() ?? redirectTo;
}

// MUST match the backend's EMAIL_FROM / config.emailFrom (backend/src/config/env.ts).
// This previously read "pitchnestapp@gmail.com" — an address that has never sent
// anything: Resend delivers from the verified pitchnest.app domain, and a
// gmail.com sender is not something Resend can authenticate at all. Users
// searched their inbox for the wrong sender and concluded the email never
// arrived, which is exactly the bug this string caused.
const SENDER_ADDRESS = "hello@pitchnest.app";

const steps = [
  {
    num: 1,
    label: "Open the email",
    detail: (
      <>
        from <span className="text-brand-500 font-bold">{SENDER_ADDRESS}</span>{" "}
        — check spam/promotions if you don't see it
      </>
    ),
  },
  {
    num: 2,
    label: 'Enter the code above or click "Verify my email"',
    detail: "in the email to confirm your address",
  },
  {
    num: 3,
    label: "You'll be logged in",
    detail: "and taken straight to your dashboard",
  },
];

// Full screen loader shown while verifying token
function TokenVerifyingScreen() {
  return (
    <AuthShell>
      <div role="status" className="flex flex-col items-start gap-4">
        <Loader2 className="animate-spin text-brand-600 dark:text-brand-400" size={28} aria-hidden="true" />
        <AuthHeading title="Verifying your email…">Hang tight, this takes just a second.</AuthHeading>
      </div>
    </AuthShell>
  );
}

// Shown if token is invalid or expired
function TokenErrorScreen({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const navigate = useNavigate();
  return (
    <AuthShell>
      <XCircle className="mb-5 text-clay-500" size={32} strokeWidth={1.5} aria-hidden="true" />
      <AuthHeading title={`Link ${message.toLowerCase().includes("expire") ? "expired" : "invalid"}`}>
        {message}. Request a new verification link below.
      </AuthHeading>

      <button type="button" onClick={onRetry} className="btn-primary mb-3 w-full py-3">
        <RefreshCw size={15} aria-hidden="true" />
        Resend verification email
      </button>

      <button type="button" onClick={() => navigate("/signup")} className="btn-secondary w-full py-3">
        Back to sign up
      </button>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialEmail =
    location.state?.email || sessionStorage.getItem("verifyEmail") || "";
  const [email, setEmail] = useState(
    initialEmail,
  );
  const [deliveryConfirmed, setDeliveryConfirmed] = useState(Boolean(initialEmail));

  // "idle"      → no token in URL, show email sent/code entry screen
  // "verifying" → token found/submitted, API call in progress
  // "error"     → URL token invalid or expired (manually entered code failures stay inline)
  const [status, setStatus] = useState<"idle" | "verifying" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [timer, setTimer] = useState(0);
  const [otp, setOtp] = useState<string[]>(new Array(6).fill(""));
  const cleanEmail = email.trim().toLowerCase();
  const hasEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const isGmail = /@(gmail|googlemail)\.com$/i.test(cleanEmail);

  const verifyToken = (token: string, isManual: boolean = false) => {
    setStatus("verifying");
    setErrorMessage("");
    // The signup ticket travels in a header, not the URL, so it stays out of logs.
    const ticket = getSignupTicket();
    fetch(`/api/auth/verify-email?token=${token}`, ticket ? { headers: { "X-Signup-Ticket": ticket } } : undefined)
      .then((r) => {
        if (!r.ok) {
          return r.json().then((data) => {
            throw new Error(data.message || data.error || "Invalid code");
          });
        }
        return r.json();
      })
      .then((data) => {
        if (data.token) {
          // The emailed-link path proves ownership via the high-entropy token,
          // so the server returns a session token on both "verified" and
          // "already verified" — store it and route via the server's redirectTo.
          forgetSignupTicket();
          storeAuthSession(data.user, data.token, false);
          window.location.replace(afterVerification(data.redirectTo));
        } else if (data.alreadyVerified) {
          navigate("/login", { replace: true });
        } else {
          if (isManual) {
            setErrorMessage(data.message || "Invalid code");
            setStatus("idle");
          } else {
            setErrorMessage(data.message || "Failed to verify");
            setStatus("error");
          }
        }
      })
      .catch((err: any) => {
        if (isManual) {
          setErrorMessage(err.message || "Something went wrong");
          setStatus("idle");
        } else {
          setErrorMessage(err.message || "Something went wrong");
          setStatus("error");
        }
      });
  };

  // Manual 6-digit code entry → the SCOPED, attempt-locked endpoint. Unlike the
  // emailed link (a long high-entropy token verified by verifyToken), the code
  // is low-entropy, so it is checked server-side only against THIS email's token
  // row with a per-account lockout. Requires the email (from signup/login
  // redirect state); without it the server returns a generic error and the user
  // falls back to the email link.
  const verifyOtp = (code: string) => {
    if (!hasEmail) {
      setErrorMessage("Enter the email address you used to sign up first.");
      return;
    }
    setStatus("verifying");
    setErrorMessage("");
    fetch("/api/auth/verify-email-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: cleanEmail, code, ticket: getSignupTicket() ?? undefined }),
    })
      .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
      .then(({ ok, data }) => {
        if (ok && data.message === "Email verified successfully" && data.token) {
          forgetSignupTicket();
          storeAuthSession(data.user, data.token, false);
          window.location.replace(afterVerification(data.redirectTo));
        } else if (ok && data.alreadyVerified) {
          // Account is already verified (e.g. verified on another device). No
          // token is issued without a matching code — send them to log in.
          navigate("/login", { replace: true });
        } else {
          setErrorMessage(data.message || "Invalid code");
          setStatus("idle");
        }
      })
      .catch((err: any) => {
        setErrorMessage(err.message || "Something went wrong");
        setStatus("idle");
      });
  };

  // 1. Initial URL Token verification
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (token) {
      window.history.replaceState(window.history.state, "", "/verify");
      verifyToken(token, false);
    }
  }, []);

  // 2. Poll for cross-device verification status
  useEffect(() => {
    const storedToken = getAuthToken();
    if (!storedToken || status === "verifying") return;

    const interval = setInterval(() => {
      fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${storedToken}` },
      })
        .then((res) => {
          if (res.ok) return res.json();
          throw new Error("Me query failed");
        })
        .then((data) => {
          if (data.isEmailVerified) {
            clearInterval(interval);
            const storedUser = getStoredUser();
            if (storedUser) {
              try {
                const userObj = JSON.parse(storedUser);
                userObj.isEmailVerified = true;
                updateStoredUser(userObj);
              } catch (e) {}
            }
            navigate(afterVerification(data.onboardingCompleted ? "/dashboard" : "/onboarding"), { replace: true });
          }
        })
        .catch(() => {});
    }, 3000);

    return () => clearInterval(interval);
  }, [navigate, status]);

  // 3. Resend timer countdown ticking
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

  const handleResend = async () => {
    if (!hasEmail) {
      setErrorMessage("Enter a valid email address first.");
      setStatus("idle");
      return;
    }
    setResending(true);
    sessionStorage.setItem("verifyEmail", cleanEmail);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email: cleanEmail }),
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDeliveryConfirmed(true);
        setResent(true);
        setTimer(60);
        setErrorMessage("");
        setStatus("idle"); // reset back to verification input page if error was showing
      } else {
        setErrorMessage(
          data.error || "We couldn't send the email just now. Please try again in a moment.",
        );
        setStatus("idle");
        if (data.isEmailVerified) {
          setTimeout(() => navigate("/login", { replace: true }), 2500);
        }
      }
    } catch {
      setErrorMessage(
        "We couldn't reach the server. Check your connection and try again.",
      );
      setStatus("idle");
    } finally {
      setResending(false);
    }
  };

  const handleOtpChange = (value: string, index: number) => {
    if (isNaN(Number(value))) return;

    const newOtp = [...otp];
    newOtp[index] = value;
    setOtp(newOtp);

    // Clear inline error when typing
    setErrorMessage("");

    // Shift focus to next input field
    if (value !== "") {
      const nextInput = document.getElementById(`otp-${index + 1}`);
      if (nextInput) {
        (nextInput as HTMLInputElement).focus();
      }
    }

    // Auto-verify if all 6 digits are typed
    const otpCode = newOtp.join("");
    if (otpCode.length === 6) {
      verifyOtp(otpCode);
    }
  };

  const handleOtpPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!digits) return;
    event.preventDefault();
    const nextOtp = new Array(6).fill("");
    digits.split("").forEach((digit, index) => {
      nextOtp[index] = digit;
    });
    setOtp(nextOtp);
    setErrorMessage("");
    document.getElementById(`otp-${Math.min(digits.length, 6) - 1}`)?.focus();
    if (digits.length === 6) verifyOtp(digits);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === "Backspace") {
      const newOtp = [...otp];
      if (otp[index] === "") {
        // Shift focus to previous field and clear it
        const prevInput = document.getElementById(`otp-${index - 1}`);
        if (prevInput) {
          (prevInput as HTMLInputElement).focus();
          newOtp[index - 1] = "";
        }
      } else {
        newOtp[index] = "";
      }
      setOtp(newOtp);
    }
  };

  return (
    <AnimatePresence mode="wait">
      {status === "verifying" && <TokenVerifyingScreen key="verifying" />}

      {status === "error" && (
        <TokenErrorScreen
          key="error"
          message={errorMessage}
          onRetry={handleResend}
        />
      )}

      {status === "idle" && (
        <AuthShell key="idle">
            <div>
              {/* Sent badge */}
              <div className="mb-5 flex">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-positive-50 px-3 py-1 text-xs font-semibold text-positive-700 dark:bg-positive-500/10 dark:text-positive-300">
                  <CheckCircle size={13} />
                  {deliveryConfirmed
                    ? "Email sent"
                    : hasEmail
                      ? "Email address entered"
                      : "Email address needed"}
                </span>
              </div>

              {/* Heading */}
              <h1 className="mb-2 font-display text-[2rem] font-semibold leading-tight tracking-[-0.03em] text-ink-950 dark:text-ink-50">
                {deliveryConfirmed
                  ? "Check your inbox"
                  : hasEmail
                    ? "Enter your code"
                    : "Verify your email"}
              </h1>
              <p className="mb-1 text-sm text-ink-600 dark:text-ink-400">
                {deliveryConfirmed
                  ? "We sent a verification code to"
                  : hasEmail
                    ? "Use a code you already received, or request a fresh one for"
                    : "Enter the address you used to sign up, then request a fresh code."}
              </p>
              {deliveryConfirmed ? (
                <p className="mb-8 text-sm font-semibold text-ink-950 dark:text-ink-50">
                  {cleanEmail}
                </p>
              ) : (
                <div className="mb-6 mt-4">
                  <label htmlFor="verification-email" className={authLabel}>
                    Email
                  </label>
                  <input
                    id="verification-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setDeliveryConfirmed(false);
                      setErrorMessage("");
                    }}
                    autoComplete="email"
                    placeholder="you@startup.com"
                    className="input-field py-3"
                  />
                </div>
              )}

              {/* 6-Digit OTP Box UI */}
              {hasEmail && (
                <fieldset className="mb-6">
                  <legend className="sr-only">Six-digit verification code</legend>
                  <div className="flex gap-2">
                    {otp.map((digit, index) => (
                      <input
                        key={index}
                        id={`otp-${index}`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        aria-label={`Verification code digit ${index + 1}`}
                        aria-describedby={errorMessage ? "verification-error" : undefined}
                        aria-invalid={Boolean(errorMessage)}
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChange(e.target.value, index)}
                        onKeyDown={(e) => handleKeyDown(e, index)}
                        onPaste={handleOtpPaste}
                        onFocus={(e) => e.target.select()}
                        className="input-field tabular h-13 w-11 px-0 text-center font-display text-xl font-semibold sm:w-12"
                      />
                    ))}
                  </div>
                </fieldset>
              )}

              {/* Inline Error Message */}
              {errorMessage && (
                <p id="verification-error" role="alert" className={cn(authError, "mb-6")}>
                  {errorMessage}
                </p>
              )}

              {/* Steps */}
              {hasEmail && <div className="mb-6 space-y-3 border-y border-ink-200 py-5 dark:border-ink-800">
                {steps.map((s) => (
                  <div key={s.num} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-6 w-6 min-w-6 items-center justify-center rounded-full border border-ink-300 text-[11px] font-semibold text-ink-700 dark:border-ink-700 dark:text-ink-300">
                      {s.num}
                    </span>
                    <p className="text-sm leading-relaxed text-ink-600 dark:text-ink-400">
                      <span className="font-semibold text-ink-900 dark:text-ink-100">
                        {s.label}
                      </span>{" "}
                      {s.detail}
                    </p>
                  </div>
                ))}
              </div>}

              {/* Open Gmail */}
              {isGmail && <a
                href="https://mail.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary mb-3 w-full py-3"
              >
                <Mail size={15} aria-hidden="true" />
                Open Gmail
              </a>}

              {/* Resend */}
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || timer > 0}
                className="btn-secondary mb-5 w-full py-3"
              >
                {resending ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Sending…
                  </>
                ) : timer > 0 ? (
                  <>
                    <CheckCircle size={15} className="text-positive-500" />
                    <span className="text-ink-500 dark:text-ink-400">
                      Resend in {timer}s
                    </span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={15} />
                    Resend verification email
                  </>
                )}
              </button>

              {/* Footer */}
              <p className="mb-2 text-sm text-ink-600 dark:text-ink-400">
                Wrong email?{" "}
                <Link to="/signup" className={authLink}>
                  Change email address
                </Link>
              </p>
              <p className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
                <Clock size={12} aria-hidden="true" />
                Link and code expire in 24 hours
              </p>
            </div>
        </AuthShell>
      )}
    </AnimatePresence>
  );
}
