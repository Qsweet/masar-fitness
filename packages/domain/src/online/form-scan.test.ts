import { describe, expect, it } from "vitest";
import {
  POSE_LANDMARK,
  createFormScanSession,
  finalizeFormScan,
  jointAngleDeg,
  processFormFrame,
  type PosePoint,
} from "./form-scan";

function buildSyntheticBody(kneeBendRatio: number, leanOffsetX = 0.02): PosePoint[] {
  const pts: PosePoint[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.95,
  }));
  const hipY = 0.48 + kneeBendRatio * 0.2;
  const kneeX = 0.5 + kneeBendRatio * 0.14;
  const kneeY = 0.7;
  const shoulderY = hipY - 0.24;
  const shoulderX = 0.5 + leanOffsetX;

  pts[POSE_LANDMARK.NOSE] = { x: shoulderX, y: shoulderY - 0.1, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_SHOULDER] = { x: shoulderX - 0.04, y: shoulderY, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_SHOULDER] = { x: shoulderX + 0.04, y: shoulderY, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_ELBOW] = { x: shoulderX - 0.06, y: shoulderY + 0.1, visibility: 0.95 };
  pts[POSE_LANDMARK.RIGHT_ELBOW] = { x: shoulderX + 0.06, y: shoulderY + 0.1, visibility: 0.95 };
  pts[POSE_LANDMARK.LEFT_WRIST] = { x: shoulderX - 0.06, y: shoulderY + 0.2, visibility: 0.95 };
  pts[POSE_LANDMARK.RIGHT_WRIST] = { x: shoulderX + 0.06, y: shoulderY + 0.2, visibility: 0.95 };
  pts[POSE_LANDMARK.LEFT_HIP] = { x: 0.47, y: hipY, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_HIP] = { x: 0.53, y: hipY, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_KNEE] = { x: kneeX - 0.03, y: kneeY, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_KNEE] = { x: kneeX + 0.03, y: kneeY, visibility: 0.98 };
  pts[POSE_LANDMARK.LEFT_ANKLE] = { x: 0.47, y: 0.9, visibility: 0.98 };
  pts[POSE_LANDMARK.RIGHT_ANKLE] = { x: 0.53, y: 0.9, visibility: 0.98 };
  return pts;
}

describe("form-scan biomechanics engine", () => {
  it("computes right-angle joint geometry accurately", () => {
    const angle = jointAngleDeg({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(angle).toBe(90);
  });

  it("counts completed squat reps and generates per-rep scores & report", () => {
    const session = createFormScanSession({ exerciseId: "squat", heightCm: 175 });
    let t = 0;

    // Simulate 3 realistic controlled squat reps (~2.8s each with bottom hold & lockout)
    for (let rep = 0; rep < 3; rep += 1) {
      const steps = [0, 0, 0.25, 0.55, 0.85, 1.0, 1.0, 1.0, 0.75, 0.45, 0.15, 0, 0, 0];
      for (const ratio of steps) {
        processFormFrame(session, t, buildSyntheticBody(ratio, 0.03));
        t += 220;
      }
      t += 450;
    }

    const report = finalizeFormScan(session);
    expect(report.totalReps).toBe(3);
    expect(report.framesAnalyzed).toBe(42);
    expect(report.averageScore).toBeGreaterThanOrEqual(70);
    expect(report.reps).toHaveLength(3);
    expect(report.nextSessionTips.length).toBeGreaterThan(0);
    expect(report.wave.length).toBeGreaterThan(10);
  });

  it("rejects rapid noisy wobbles under 1s so it never false-counts reps", () => {
    const session = createFormScanSession({ exerciseId: "squat" });
    let t = 0;
    for (let wobble = 0; wobble < 5; wobble += 1) {
      for (const ratio of [0, 0.9, 0]) {
        processFormFrame(session, t, buildSyntheticBody(ratio));
        t += 120;
      }
    }
    expect(finalizeFormScan(session).totalReps).toBe(0);
  });

  it("applies gentler squat depth threshold in pregnant clinical mode", () => {
    const standard = createFormScanSession({ exerciseId: "squat", femaleStage: "standard" });
    const pregnant = createFormScanSession({ exerciseId: "squat", femaleStage: "pregnant" });
    expect(pregnant.exercise.idealDepthDeg).toBeGreaterThan(standard.exercise.idealDepthDeg);
  });

  it("refuses guessed knee angles when knees/ankles are hidden or out of frame", () => {
    const session = createFormScanSession({ exerciseId: "squat" });
    const upperBodyOnly = buildSyntheticBody(0);
    upperBodyOnly[POSE_LANDMARK.LEFT_KNEE] = { x: 0.5, y: 1.25, visibility: 0.1 };
    upperBodyOnly[POSE_LANDMARK.RIGHT_KNEE] = { x: 0.5, y: 1.25, visibility: 0.1 };
    upperBodyOnly[POSE_LANDMARK.LEFT_ANKLE] = { x: 0.5, y: 1.5, visibility: 0.05 };
    upperBodyOnly[POSE_LANDMARK.RIGHT_ANKLE] = { x: 0.5, y: 1.5, visibility: 0.05 };
    const live = processFormFrame(session, 100, upperBodyOnly);
    expect(live.bodyDetected).toBe(false);
    expect(live.primaryAngleDeg).toBeNull();
    expect(live.depthStatusAr).toBe("خارج الكادر");
  });
});
