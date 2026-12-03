// ── The headline numbers of a session, by assessment version ────────────────
// One definition for every reader (organization analytics, history, the PDF,
// public sharing, founder memory, trial emails), so they cannot disagree.
//
//   v1   Sessions scored before Evaluation V2: four category scores (delivery,
//        clarity, scalability, readiness); the overall is their mean. Only a
//        complete evaluation has v1 numbers.
//   v2   Pitch Performance and Investment Readiness from the canonical
//        assessment. They are never derived from v1, never combined into one
//        number, and a v2 session carries no `scores` key in evaluation_report.
//   none Nothing to show: the evaluation failed, the pitch was too short, or
//        the assessment is still running. This is never reported as 0.
//
// No imports on purpose: the backend and the frontend copy (FE/lib/
// sessionScores.ts) stay small and identical in behaviour.

export interface V1Categories {
  delivery: number;
  clarity: number;
  scalability: number;
  readiness: number;
}

export type V2ScoreStatus = "scored" | "provisional" | "not_scored";

export type HeadlineScores =
  | { version: "v1"; overall: number; categories: V1Categories }
  | {
      version: "v2";
      pitchPerformance: number | null;
      investmentReadiness: number | null;
      pitchPerformanceStatus: V2ScoreStatus | null;
      investmentReadinessStatus: V2ScoreStatus | null;
    }
  | { version: "none"; reason: "failed" | "insufficient" | "pending" | "unscored" };

const num = (v: unknown) => Number(v) || 0;

/** The four v1 categories as numbers (missing or invalid → 0, as v1 always did). */
export function v1Categories(scores: unknown): V1Categories {
  const s = (scores && typeof scores === "object" ? scores : {}) as Record<string, unknown>;
  return { delivery: num(s.delivery), clarity: num(s.clarity), scalability: num(s.scalability), readiness: num(s.readiness) };
}

/** The v1 arithmetic only: the rounded mean of the four categories. */
export function meanOfV1Categories(scores: unknown): number {
  const c = v1Categories(scores);
  return Math.round((c.delivery + c.clarity + c.scalability + c.readiness) / 4);
}

function parsedReport(value: unknown): Record<string, any> | null {
  if (value && typeof value === "object") return value as Record<string, any>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** A session assessed under Evaluation V2 (column or compatibility payload). */
export function isV2Session(session: unknown): boolean {
  const s = (session ?? {}) as Record<string, any>;
  const version = s.assessment_version ?? parsedReport(s.evaluation_report)?.assessmentVersion;
  return typeof version === "string" && version.startsWith("v2");
}

/**
 * The v1 overall of a report, or null when it has none: not complete (failed,
 * too short, still running), no v1 scores (a v2 session), or not a report.
 */
export function legacyOverall(report: unknown): number | null {
  const r = parsedReport(report);
  if (!r || !r.scores || typeof r.scores !== "object") return null;
  if (typeof r.assessmentVersion === "string" && r.assessmentVersion.startsWith("v2")) return null;
  const status = r.evaluationStatus;
  if (status === undefined || status === null) {
    // Reports saved before evaluationStatus existed: an all-zero report was
    // the old "too short" marker; anything else was a complete evaluation.
    const c = v1Categories(r.scores);
    if (c.delivery + c.clarity + c.scalability + c.readiness === 0) return null;
  } else if (status !== "complete") {
    return null;
  }
  return meanOfV1Categories(r.scores);
}

function v2Score(value: unknown): number | null {
  const n = Number(value);
  return value === null || value === undefined || !Number.isFinite(n) ? null : Math.round(n);
}

function v2Status(value: unknown): V2ScoreStatus | null {
  return value === "scored" || value === "provisional" || value === "not_scored" ? value : null;
}

/**
 * The headline numbers of a session. v2 numbers are read from the fields the
 * safe score view provides (pp_score, ir_score and their statuses); a v2
 * session without them is still being assessed or was not scored.
 */
export function headlineScores(session: unknown): HeadlineScores {
  const s = (session ?? {}) as Record<string, any>;
  const report = parsedReport(s.evaluation_report);
  if (isV2Session(s)) {
    const pitchPerformance = v2Score(s.pp_score);
    const investmentReadiness = v2Score(s.ir_score);
    if (pitchPerformance === null && investmentReadiness === null) {
      const status = report?.evaluationStatus;
      return { version: "none", reason: status === "failed" ? "failed" : status === "insufficient_data" ? "insufficient" : status === "complete" ? "unscored" : "pending" };
    }
    return {
      version: "v2",
      pitchPerformance,
      investmentReadiness,
      pitchPerformanceStatus: v2Status(s.pp_status),
      investmentReadinessStatus: v2Status(s.ir_status),
    };
  }
  const overall = legacyOverall(report);
  if (overall === null) {
    const status = report?.evaluationStatus;
    return { version: "none", reason: status === "failed" ? "failed" : status === "insufficient_data" ? "insufficient" : "unscored" };
  }
  return { version: "v1", overall, categories: v1Categories(report!.scores) };
}
