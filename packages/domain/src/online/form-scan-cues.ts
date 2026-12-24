import type { FormExerciseSpec, FormScanExerciseId, FormScanPhase } from "./form-scan-specs";

const TORSO_CUE_MARGIN = 6;
const SYMMETRY_CUE_MARGIN = 3;

export function missingBodyCue(exerciseId: FormScanExerciseId): {
  cueAr: string;
  voiceCueAr: string;
} {
  if (exerciseId === "pushup" || exerciseId === "overhead_press") {
    return {
      cueAr: "ما أشوف ذراعيك وجسمك كامل — ارجع شوي ورا عشان أتابعك زين",
      voiceCueAr: "ارجع شوي ورا عشان أشوف جسمك كامل",
    };
  }
  return {
    cueAr: "ما أشوف ركبتيك ورجليك زين — ارجع خطوتين ورا عشان أقيّم نزولك صح",
    voiceCueAr: "ما أشوف ركبتيك، ارجع خطوتين ورا",
  };
}

export function buildLiveCue(
  ex: FormExerciseSpec,
  phase: FormScanPhase,
  torsoLeanDeg: number,
  symmetryTiltDeg: number,
): string {
  if (torsoLeanDeg > ex.maxTorsoLeanDeg + TORSO_CUE_MARGIN) {
    return ex.id === "pushup" ? "شدّ بطنك وظهرك — لا ينزل الحوض" : "ارفع صدرك قدّام — ظهرك مال شوي";
  }
  if (symmetryTiltDeg > ex.maxSymmetryTiltDeg + SYMMETRY_CUE_MARGIN)
    return "وازن كتفيك ووركك سوا — ممتاز";
  if (phase === "descending") return "انزل على مهلك بتحكّم — واحد.. ثنين.. ثلاثة";
  if (phase === "bottom") return "أيوه كذا! ادفع فوق بقوّة!";
  if (phase === "ascending") return "اطلع بثبات — يا سلام عليك!";
  if (phase === "lockout") return "كفو والله! تكرار ممتاز — اللي بعده";
  return `أيوه كذا جسمك واضح زين — سمّ بالله وابدأ تمرين ${ex.nameAr}`;
}

export function buildCoachStatusLabels(
  ex: FormExerciseSpec,
  primaryAngleDeg: number,
  torsoLeanDeg: number,
  symmetryTiltDeg: number,
  phase: FormScanPhase,
) {
  const inverted = ex.invertedDirection === true;
  const goodDepth = inverted
    ? primaryAngleDeg >= ex.idealDepthDeg
    : primaryAngleDeg <= ex.idealDepthDeg;
  const depthStatusAr =
    phase === "ready" ? "بانتظار النزول" : goodDepth ? "عمق ممتاز ✓" : "انزل شوي أكثر";
  const postureStatusAr =
    torsoLeanDeg > ex.maxTorsoLeanDeg + TORSO_CUE_MARGIN
      ? "ارفع صدرك شوي"
      : symmetryTiltDeg > ex.maxSymmetryTiltDeg + SYMMETRY_CUE_MARGIN
        ? "وازن كتفيك"
        : "ظهرك مستقيم ✓";
  return { depthStatusAr, postureStatusAr };
}
