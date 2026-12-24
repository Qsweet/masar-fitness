/** أنواع نتائج فحص الجسم (التأطير وتقرير القوام)، مفصولة عن منطق `body-scan.ts`. */
export type BodyScanView = "front" | "side";
export type FramingInstructionCode =
  | "no_body"
  | "step_back"
  | "step_closer"
  | "move_right"
  | "move_left"
  | "turn_sideways"
  | "hold_still";

export interface FramingCheckResult {
  readonly ready: boolean;
  readonly code: FramingInstructionCode;
  readonly cueAr: string;
  readonly voiceAr: string;
}

export interface PostureMetricItem {
  readonly key: string;
  readonly labelAr: string;
  readonly valueAr: string;
  readonly standardAr: string;
  readonly status: "pass" | "warn" | "fault";
  readonly noteAr: string;
}

export interface MusclePriorityItem {
  readonly areaAr: string;
  readonly reasonAr: string;
  readonly actionAr: string;
}

export interface BodyAssessmentReport {
  readonly overallScore: number;
  readonly postureGradeAr: string;
  readonly shoulderToHipRatio: number;
  readonly bodyShapeNoteAr: string;
  readonly metrics: readonly PostureMetricItem[];
  readonly musclePriorities: readonly MusclePriorityItem[];
  readonly correctiveTips: readonly string[];
  readonly summaryAr: string;
  readonly capturedAtIso: string;
}
