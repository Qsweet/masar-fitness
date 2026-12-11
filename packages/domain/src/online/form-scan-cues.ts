import type { FormExerciseSpec, FormScanExerciseId, FormScanPhase } from "./form-scan-specs";

const TORSO_CUE_MARGIN = 6;
const SYMMETRY_CUE_MARGIN = 3;

export function missingBodyCue(exerciseId: FormScanExerciseId): { cueAr: string; voiceCueAr: string } {
  if (exerciseId === "pushup" || exerciseId === "overhead_press") {
    return {
      cueAr: "ما أشوف ذراعيك وجسمك كامل — ارجع شوي للخلف عشان أتابعك زين",
      voiceCueAr: "ارجع شوي للخلف عشان أشوف جسمك كامل",
    };
  }
  return {
    cueAr: "ما أشوف ركبتيك ورجليك داخل الكاميرا — ارجع خطوتين للخلف عشان أقيّم نزولك صح",
    voiceCueAr: "ما أشوف ركبتيك، ارجع خطوتين للخلف",
  };
}

export function buildLiveCue(
  ex: FormExerciseSpec,
  phase: FormScanPhase,
  torsoLeanDeg: number,
  symmetryTiltDeg: number,
): string {
  if (torsoLeanDeg > ex.maxTorsoLeanDeg + TORSO_CUE_MARGIN) {
    return ex.id === "pushup" ? "شدّ بطنك وظهرك — لا تخلي الحوض ينزل" : "ارفع صدرك للأمام — ظهرك مال شوي";
  }
  if (symmetryTiltDeg > ex.maxSymmetryTiltDeg + SYMMETRY_CUE_MARGIN) return "وازن كتفيك ووركك بالتساوي يا بطل";
  if (phase === "descending") return "انزل على مهلك وبتحكم — عدّ 1..2..3";
  if (phase === "bottom") return "أيوه كذا! ادفع فوق بقوة!";
  if (phase === "ascending") return "اطلع بثبات — ممتاز!";
  if (phase === "lockout") return "كفو! تكرار بطل — جهّز للي بعده";
  return `أيوه كذا جسمك واضح زين — ابدأ تمرين ${ex.nameAr}`;
}

export function buildCoachStatusLabels(
  ex: FormExerciseSpec,
  primaryAngleDeg: number,
  torsoLeanDeg: number,
  symmetryTiltDeg: number,
  phase: FormScanPhase,
) {
  const inverted = ex.invertedDirection === true;
  const goodDepth = inverted ? primaryAngleDeg >= ex.idealDepthDeg : primaryAngleDeg <= ex.idealDepthDeg;
  const depthStatusAr = phase === "ready" ? "بانتظار النزول" : goodDepth ? "عمق ممتاز ✓" : "انزل شوي أكثر";
  const postureStatusAr =
    torsoLeanDeg > ex.maxTorsoLeanDeg + TORSO_CUE_MARGIN
      ? "ارفع صدرك شوي"
      : symmetryTiltDeg > ex.maxSymmetryTiltDeg + SYMMETRY_CUE_MARGIN
        ? "وازن كتفيك"
        : "ظهرك مستقيم ✓";
  return { depthStatusAr, postureStatusAr };
}
