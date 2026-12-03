import { legacyOverall } from "./sessionScores";

type Row = Record<string, any>;

const reportOf = (row: Row): Row => {
  const report = row?.evaluation_report;
  if (report && typeof report === "object") return report;
  if (typeof report === "string") {
    try { return JSON.parse(report) || {}; } catch { return {}; }
  }
  return {};
};

export function sessionModeOf(row: unknown): "panel" | "coach" | "solo" {
  const s = (row ?? {}) as Row;
  const mode = String(s.mode ?? reportOf(s).mode ?? "panel").toLowerCase();
  return mode === "coach" || mode === "solo" ? mode : "panel";
}

export function sessionVersionOf(row: unknown): "v1" | "v2" | "none" {
  const s = (row ?? {}) as Row;
  const version = String(s.assessment_version ?? reportOf(s).assessmentVersion ?? "").toLowerCase();
  if (version.startsWith("v2")) return "v2";
  return legacyOverall(reportOf(s)) === null ? "none" : "v1";
}

function summaryOf(row: Row): Row | null {
  const direct = row?.assessment_v2;
  if (direct && typeof direct === "object") return direct;
  const previous = reportOf(row).previous_attempt;
  return previous && typeof previous === "object" && String(previous.assessmentVersion || "").startsWith("v2")
    ? previous
    : null;
}

function ratedDimensions(summary: Row): string[] {
  if (Array.isArray(summary.ratedDimensions)) {
    return [...new Set(summary.ratedDimensions.filter((id: unknown) => typeof id === "string"))].sort();
  }
  const levels = summary.dimensionLevels ?? summary.dimension_levels;
  if (!levels || typeof levels !== "object") return [];
  return Object.entries(levels)
    .filter(([, level]) => typeof level === "string" && /^L[1-5][+-]?$/.test(level))
    .map(([id]) => id)
    .sort();
}

function coverageBand(summary: Row): string {
  if (summary.coverageBand === "thin" || summary.coverageBand === "partial" || summary.coverageBand === "broad") {
    return summary.coverageBand;
  }
  const coverage = summary.coverage && typeof summary.coverage === "object" ? summary.coverage : {};
  const assessable = Number(coverage.assessable) || 0;
  const evaluated = Number(coverage.evaluated) || 0;
  if (assessable < 2 || evaluated < 2) return "thin";
  const ratio = evaluated / assessable;
  return ratio < 0.6 ? "thin" : ratio < 0.85 ? "partial" : "broad";
}

/** V2 scores compare only inside the same version, mode, rubric, stage and evidence cohort. */
export function sameComparableV2Cohort(leftRow: unknown, rightRow: unknown): boolean {
  const left = summaryOf((leftRow ?? {}) as Row);
  const right = summaryOf((rightRow ?? {}) as Row);
  if (!left || !right) return false;
  const leftMode = String(left.mode ?? sessionModeOf(leftRow));
  const rightMode = String(right.mode ?? sessionModeOf(rightRow));
  return String(left.assessmentVersion ?? "").startsWith("v2")
    && left.assessmentVersion === right.assessmentVersion
    && left.rubricVersion === right.rubricVersion
    && left.stageBand === right.stageBand
    && leftMode === rightMode
    && coverageBand(left) === coverageBand(right)
    && ratedDimensions(left).join(",") === ratedDimensions(right).join(",");
}

function comparableScore(left: Row, right: Row, scoreKey: "ppScore" | "irScore", statusKey: "ppStatus" | "irStatus"): number | null {
  const a = Number(left[scoreKey]);
  const b = Number(right[scoreKey]);
  const status = left[statusKey];
  if (!Number.isFinite(a) || !Number.isFinite(b) || status !== right[statusKey]
    || (status !== "scored" && status !== "provisional")) return null;
  return Math.round(a) - Math.round(b);
}

export interface SessionScoreDeltas {
  overall: number | null;
  pitchPerformance: number | null;
  investmentReadiness: number | null;
}

/** Per-metric deltas; V2 deliberately has no combined overall score. */
export function comparableScoreDeltas(currentRow: unknown, previousRow: unknown): SessionScoreDeltas {
  const current = (currentRow ?? {}) as Row;
  const previous = (previousRow ?? {}) as Row;
  const currentVersion = sessionVersionOf(current);
  if (currentVersion !== sessionVersionOf(previous) || sessionModeOf(current) !== sessionModeOf(previous)) {
    return { overall: null, pitchPerformance: null, investmentReadiness: null };
  }
  if (currentVersion === "v1") {
    const a = legacyOverall(reportOf(current));
    const b = legacyOverall(reportOf(previous));
    return { overall: a === null || b === null ? null : a - b, pitchPerformance: null, investmentReadiness: null };
  }
  if (currentVersion !== "v2" || !sameComparableV2Cohort(current, previous)) {
    return { overall: null, pitchPerformance: null, investmentReadiness: null };
  }
  const a = summaryOf(current)!;
  const b = summaryOf(previous)!;
  return {
    overall: null,
    pitchPerformance: comparableScore(a, b, "ppScore", "ppStatus"),
    investmentReadiness: comparableScore(a, b, "irScore", "irStatus"),
  };
}

/** Return the completed V2 headline fields from the owner list API. */
export function v2Headline(row: unknown): { pp: number | null; ir: number | null; ppStatus: string | null; irStatus: string | null } {
  const summary = summaryOf((row ?? {}) as Row);
  if (!summary) return { pp: null, ir: null, ppStatus: null, irStatus: null };
  const pp = Number(summary.ppScore);
  const ir = Number(summary.irScore);
  return {
    pp: summary.ppScore === null || summary.ppScore === undefined || !Number.isFinite(pp) ? null : Math.round(pp),
    ir: summary.irScore === null || summary.irScore === undefined || !Number.isFinite(ir) ? null : Math.round(ir),
    ppStatus: typeof summary.ppStatus === "string" ? summary.ppStatus : null,
    irStatus: typeof summary.irStatus === "string" ? summary.irStatus : null,
  };
}
