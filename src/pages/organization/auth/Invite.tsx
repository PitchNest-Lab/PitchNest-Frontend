import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Building2, Loader2, LockKeyhole } from "lucide-react";
import { useAuth } from "../../../contexts/AuthContext";
import { AuthHeading, AuthShell, authAlert, authError, authLabel, authLink } from "../../../components/auth/AuthShell";
import { cn } from "../../../lib/utils";

type InviteInfo = { email: string; role: string; organizationName: string };

export default function OrganizationInvite() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { orgLogin } = useAuth();
  const [token] = useState(() => searchParams.get("token") || "");
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, "", "/organization-invite");
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      setError("This invitation link is invalid.");
      setLoading(false);
      return;
    }
    let active = true;
    fetch(`/api/auth/organization-invite?token=${encodeURIComponent(token)}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "This invitation is no longer available.");
        if (active) setInvite(body.data);
      })
      .catch((cause) => active && setError(cause instanceof Error ? cause.message : "Could not load invitation."))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [token]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/auth/organization-invite/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not accept this invitation.");
      await orgLogin(body.user.email, password, false);
      navigate("/organization", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not accept this invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell panel="organization">
        {loading ? (
          <div role="status" className="flex items-center gap-3 text-ink-600 dark:text-ink-400"><Loader2 className="animate-spin" size={18} aria-hidden="true" /> Loading invitation…</div>
        ) : invite ? (
          <>
            <p className="eyebrow mb-3"><Building2 size={14} aria-hidden="true" /> Organization invitation</p>
            <AuthHeading title={`Join ${invite.organizationName}`}>
              Set up your individual {invite.role} account. This invitation is for <strong className="font-semibold text-ink-900 dark:text-ink-100">{invite.email}</strong>.
            </AuthHeading>
            <form onSubmit={submit} className="space-y-4">
              <label className="block">
                <span className={authLabel}>Your name</span>
                <input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={120} required autoComplete="name" className="input-field py-3" />
              </label>
              <label className="block">
                <span className={authLabel}>Password</span>
                <span className="relative block">
                  <LockKeyhole size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" aria-hidden="true" />
                  <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={10} maxLength={72} required autoComplete="new-password" className="input-field py-3 pl-10" />
                </span>
              </label>
              <label className="block">
                <span className={authLabel}>Confirm password</span>
                <input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} minLength={10} maxLength={72} required autoComplete="new-password" className="input-field py-3" />
              </label>
              {error && <p role="alert" className={authError}>{error}</p>}
              <button disabled={submitting} className="btn-primary w-full py-3 text-base">
                {submitting ? "Setting up account…" : "Accept invitation"}
              </button>
            </form>
          </>
        ) : (
          <>
            <AuthHeading title="Invitation unavailable" />
            <p role="alert" className={authAlert}>{error}</p>
            <Link to="/organization-login" className={cn(authLink, "mt-6 inline-block text-sm")}>Go to organization sign in</Link>
          </>
        )}
    </AuthShell>
  );
}
