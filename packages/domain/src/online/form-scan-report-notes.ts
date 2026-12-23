import type { FormCheckItem, FormRepAnalysis } from "./form-scan-specs";

const GREAT_SCORE_THRESHOLD = 88;
const GOOD_SCORE_THRESHOLD = 75;
const FAULT_SEVERITY = 2;

export function summarizeReportNarrative(
  exerciseNameAr: string,
  totalReps: number,
  averageScore: number,
): string {
  if (totalReps === 0) {
    return "لم يتم رصد تكرارات مكتملة بعد — تأكد من ظهور الجسم بالكامل وتنفيذ تكرار واحد على الأقل بمدى كامل.";
  }
  if (averageScore >= GREAT_SCORE_THRESHOLD) {
    return `أداء ممتاز في ${exerciseNameAr} بمتوسط ${String(averageScore)}/100 عبر ${String(totalReps)} تكرارات، مع تحكم واضح وتوازن قوي.`;
  }
  if (averageScore >= GOOD_SCORE_THRESHOLD) {
    return `أداء جيد في ${exerciseNameAr} بمتوسط ${String(averageScore)}/100 — ضبط النقاط المحددة أدناه سيرفع كفاءة التمرين ويقلل الإجهاد.`;
  }
  return `متوسط الأداء ${String(averageScore)}/100 عبر ${String(totalReps)} تكرارات — ركّز على إبطاء النزول وتصحيح الزوايا قبل زيادة الوزن.`;
}

interface TipEntry {
  count: number;
  tipAr: string;
  severity: number;
}

interface StrengthEntry {
  labelAr: string;
  resultAr: string;
  standardAr: string;
  passes: number;
}

function recordCheckFinding(
  chk: FormCheckItem,
  tipBucket: Map<string, TipEntry>,
  strengthBucket: Map<string, StrengthEntry>,
) {
  if (chk.status === "pass") {
    const prev = strengthBucket.get(chk.key);
    strengthBucket.set(chk.key, {
      labelAr: chk.labelAr,
      resultAr: chk.valueAr,
      standardAr: chk.standardAr,
      passes: (prev?.passes ?? 0) + 1,
    });
    return;
  }
  const prev = tipBucket.get(chk.key);
  const severity = chk.status === "fault" ? FAULT_SEVERITY : 1;
  tipBucket.set(chk.key, {
    count: (prev?.count ?? 0) + 1,
    tipAr: chk.tipAr,
    severity: Math.max(prev?.severity ?? 0, severity),
  });
}

export function collectFindings(reps: readonly FormRepAnalysis[]) {
  let faultCount = 0;
  let warnCount = 0;
  const tipBucket = new Map<string, TipEntry>();
  const strengthBucket = new Map<string, StrengthEntry>();
  for (const rep of reps) {
    for (const chk of rep.checks) {
      if (chk.status === "fault") faultCount += 1;
      if (chk.status === "warn") warnCount += 1;
      recordCheckFinding(chk, tipBucket, strengthBucket);
    }
  }
  return { faultCount, warnCount, tipBucket, strengthBucket };
}

export function defaultTips(totalReps: number): readonly string[] {
  return totalReps > 0
    ? [
        "حافظ على نفس إيقاع النزول المتحكم في الجلسة القادمة.",
        "يمكنك زيادة الصعوبة تدريجياً (+2.5% حمل أو +2 تكرار) مع ثبات التقنية.",
        "استمر بتصوير جولة واحدة أسبوعياً لمقارنة تطور السرعة والثبات.",
      ]
    : [
        "ضع الكاميرا بزاوية جانبية على بُعد 2–3 أمتار ليظهر جسمك بالكامل.",
        "نفّذ 3 إلى 5 تكرارات كاملة بتحكم واضح ليحسب المحرك التقييم والسرعة.",
        "تأكد من إضاءة جيدة وتباين واضح بين ملابسك والخلفية.",
      ];
}
