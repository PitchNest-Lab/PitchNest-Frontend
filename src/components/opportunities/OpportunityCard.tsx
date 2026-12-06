import React from "react";
import { CalendarDays, ExternalLink, MapPin, ShieldCheck } from "lucide-react";
import { isHostedChallenge, KIND_LABELS, type Opportunity } from "../../api/opportunities";
import { cn } from "../../lib/utils";
import { trackEvent } from "../../lib/analytics";
import { HostedChallengeCard } from "./HostedChallengeCard";

function formatDate(value: string | null) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

export function StateBadge({ opportunity }: { opportunity: Pick<Opportunity, "state" | "daysLeft" | "opensOn"> }) {
  const { state, daysLeft } = opportunity;
  const label =
    state === "closed" ? "Closed" :
    state === "upcoming" ? `Opens ${formatDate(opportunity.opensOn)}` :
    state === "rolling" ? "Rolling" :
    state === "closing_soon" ? (daysLeft === 0 ? "Closes today" : `Closes in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`) :
    "Open";
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-bold",
        state === "closed" && "bg-ink-100 text-ink-500 dark:bg-ink-800 dark:text-ink-400",
        state === "closing_soon" && "bg-spot-50 text-spot-700 dark:bg-spot-500/10 dark:text-spot-300",
        state === "upcoming" && "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300",
        (state === "open" || state === "rolling") && "bg-positive-50 text-positive-700 dark:bg-positive-500/10 dark:text-positive-300",
      )}
    >
      {label}
    </span>
  );
}

/**
 * One curated opportunity. The action always leads to the organizer's own
 * page: PitchNest lists opportunities but never takes applications. The
 * exception is a challenge PitchNest hosts itself, which opens its page here.
 */
export function OpportunityCard({ opportunity }: { opportunity: Opportunity }) {
  if (isHostedChallenge(opportunity)) return <HostedChallengeCard item={opportunity} />;
  const closed = opportunity.state === "closed";
  return (
    <article
      className={cn(
        "flex h-full flex-col rounded-2xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900",
        closed && "opacity-75",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700 dark:bg-brand-950/40 dark:text-brand-300">
          {KIND_LABELS[opportunity.kind]}
        </span>
        <StateBadge opportunity={opportunity} />
      </div>
      <h2 className="mt-3 text-base font-extrabold text-ink-950 dark:text-white">{opportunity.title}</h2>
      <p className="mt-0.5 text-xs font-semibold text-ink-500 dark:text-ink-400">by {opportunity.organizer}</p>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-600 dark:text-ink-300">{opportunity.summary}</p>
      {opportunity.eligibility && (
        <p className="mt-3 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
          <span className="font-bold text-ink-700 dark:text-ink-200">Who can apply: </span>
          {opportunity.eligibility}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-medium text-ink-400">
        {opportunity.region && (
          <span className="inline-flex items-center gap-1"><MapPin size={12} /> {opportunity.region}</span>
        )}
        {opportunity.closesOn && (
          <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> Deadline {formatDate(opportunity.closesOn)}</span>
        )}
      </div>
      <div className="mt-auto pt-5">
        {opportunity.sourceUrl ? (
          <a
            href={opportunity.sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={() => trackEvent({ name: "opportunity_link_opened", properties: { kind: opportunity.kind } })}
            className={cn(
              "inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition",
              closed
                ? "border border-ink-200 text-ink-600 hover:bg-ink-50 dark:border-ink-700 dark:text-ink-300 dark:hover:bg-ink-800"
                : "btn-primary",
            )}
          >
            View official listing <ExternalLink size={14} />
          </a>
        ) : null}
        {opportunity.lastCheckedAt && (
          <p className="mt-2.5 flex items-center justify-center gap-1 text-[10px] text-ink-400">
            <ShieldCheck size={11} /> Details checked {formatDate(opportunity.lastCheckedAt.slice(0, 10))}
          </p>
        )}
      </div>
    </article>
  );
}
