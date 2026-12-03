import { describe, expect, it } from "vitest";
import { comparableScoreDeltas, sameComparableV2Cohort, sessionVersionOf, v2Headline } from "../lib/sessionComparisons";

function v1(mode: string, score: number) {
  return {
    mode,
    evaluation_report: {
      evaluationStatus: "complete",
      scores: { delivery: score, clarity: score, scalability: score, readiness: score },
    },
  };
}

function v2(overrides: Record<string, unknown> = {}) {
  return {
    assessment_version: "v2.0",
    mode: "panel",
    assessment_v2: {
      assessmentVersion: "v2.0",
      rubricVersion: "rubric-2.0.0",
      stageBand: "seed",
      mode: "panel",
      status: "complete",
      ppScore: 70,
      ppStatus: "scored",
      irScore: 62,
      irStatus: "provisional",
      dimensionLevels: { A1: "L3", B1: "L2", B4: "L4" },
      coverage: { assessable: 5, evaluated: 4 },
      ...overrides,
    },
  };
}

describe("session comparison cohorts", () => {
  it("compares V1 scores only when both sessions use the same mode", () => {
    expect(sessionVersionOf(v1("panel", 60))).toBe("v1");
    expect(comparableScoreDeltas(v1("panel", 65), v1("panel", 60))).toEqual({
      overall: 5,
      pitchPerformance: null,
      investmentReadiness: null,
    });
    expect(comparableScoreDeltas(v1("coach", 65), v1("panel", 60)).overall).toBeNull();
  });

  it("compares V2 PP and IR separately for a matching cohort", () => {
    const earlier = v2();
    const later = v2({ ppScore: 78, irScore: 68 });
    expect(sameComparableV2Cohort(later, earlier)).toBe(true);
    expect(comparableScoreDeltas(later, earlier)).toEqual({
      overall: null,
      pitchPerformance: 8,
      investmentReadiness: 6,
    });
    expect(v2Headline(later)).toEqual({ pp: 78, ir: 68, ppStatus: "scored", irStatus: "provisional" });
  });

  it("rejects cross-version, mode, stage, rubric, and coverage comparisons", () => {
    const current = v2();
    expect(comparableScoreDeltas(current, v1("panel", 60))).toEqual({
      overall: null,
      pitchPerformance: null,
      investmentReadiness: null,
    });
    for (const other of [
      v2({ mode: "coach" }),
      v2({ stageBand: "growth" }),
      v2({ rubricVersion: "rubric-3.0.0" }),
      v2({ coverage: { assessable: 5, evaluated: 2 } }),
      v2({ dimensionLevels: { A1: "L3", B1: "L2" } }),
    ]) {
      expect(sameComparableV2Cohort(current, other)).toBe(false);
      expect(comparableScoreDeltas(current, other).pitchPerformance).toBeNull();
    }
  });

  it("does not compare a metric when either score is absent or its status changed", () => {
    const current = v2({ ppStatus: "provisional", irScore: null, irStatus: "not_scored" });
    const previous = v2({ ppStatus: "scored" });
    expect(comparableScoreDeltas(current, previous)).toEqual({
      overall: null,
      pitchPerformance: null,
      investmentReadiness: null,
    });
  });
});
