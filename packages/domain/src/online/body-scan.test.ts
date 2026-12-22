import { describe, expect, it } from "vitest";
import { analyzeBodyAssessment, evaluateBodyFraming } from "./body-scan";
import { POSE_LANDMARK, type PosePoint } from "./form-scan-specs";

function makeStandingBody(
  options: { centerX?: number; span?: number; sideView?: boolean } = {},
): PosePoint[] {
  const cx = options.centerX ?? 0.5;
  const span = options.span ?? 0.72;
  const halfSh = options.sideView ? 0.04 : 0.12;
  const halfHip = options.sideView ? 0.03 : 0.09;
  const topY = 0.14;
  const ankleY = topY + span;

  const pts: PosePoint[] = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: 0.95 }));
  pts[POSE_LANDMARK.NOSE] = { x: cx, y: topY, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_SHOULDER] = { x: cx - halfSh, y: topY + 0.12, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_SHOULDER] = { x: cx + halfSh, y: topY + 0.12, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_HIP] = { x: cx - halfHip, y: topY + 0.36, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_HIP] = { x: cx + halfHip, y: topY + 0.36, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_KNEE] = { x: cx - halfHip, y: topY + 0.54, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_KNEE] = { x: cx + halfHip, y: topY + 0.54, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_ANKLE] = { x: cx - halfHip, y: ankleY, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_ANKLE] = { x: cx + halfHip, y: ankleY, visibility: 0.98 };
  return pts;
}

describe("body-scan posture & framing engine", () => {
  it("guides user to step closer when too far and move when off-center", () => {
    expect(evaluateBodyFraming(makeStandingBody({ span: 0.3 }), "front", true).code).toBe(
      "step_closer",
    );
    expect(evaluateBodyFraming(makeStandingBody({ centerX: 0.2 }), "front", true).code).toBe(
      "move_left",
    );
    expect(evaluateBodyFraming(makeStandingBody(), "front", true).ready).toBe(true);
  });

  it("produces full posture score, ratio, and muscle priorities", () => {
    const report = analyzeBodyAssessment({
      frontLandmarks: makeStandingBody(),
      sideLandmarks: makeStandingBody({ sideView: true }),
      gender: "male",
    });
    expect(report.overallScore).toBeGreaterThanOrEqual(85);
    expect(report.metrics).toHaveLength(5);
    expect(report.musclePriorities.length).toBeGreaterThan(0);
    expect(report.shoulderToHipRatio).toBeGreaterThan(1.2);
  });
});
