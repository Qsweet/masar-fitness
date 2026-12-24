import type { MusclePriorityItem, PostureMetricItem } from "./body-scan-types";
import type { FemaleStage, OnlineGender } from "./profile";

const MAX_PRIORITIES = 3;

function needsAttention(byKey: Map<string, PostureMetricItem>, keys: readonly string[]): boolean {
  return keys.some((k) => {
    const status = byKey.get(k)?.status;
    return status === "warn" || status === "fault";
  });
}

export function buildMusclePriorities(
  metrics: readonly PostureMetricItem[],
  gender: OnlineGender,
  femaleStage: FemaleStage,
): readonly MusclePriorityItem[] {
  const list: MusclePriorityItem[] = [];
  const byKey = new Map(metrics.map((m) => [m.key, m]));
  if (needsAttention(byKey, ["head", "shoulders"])) {
    list.push({
      areaAr: "أعلى الظهر والكتف الخلفي",
      reasonAr: "تحسين استقامة الكتفين وتقليل انحناء الرقبة.",
      actionAr: "أضف 3 جولات سحب أفقي وتمارين فتح الصدر في بداية الجلسة.",
    });
  }
  if (needsAttention(byKey, ["pelvis", "trunk"])) {
    const pregnant = femaleStage === "pregnant";
    list.push({
      areaAr: pregnant ? "ثبات الحوض والتنفس العميق" : "عضلات الجذع والأرداف",
      reasonAr: "تثبيت الحوض وحماية أسفل الظهر أثناء الحركة اليومية.",
      actionAr: pregnant
        ? "ركّز على تمارين ثبات الحوض اللطيفة والتنفس البطني دون ضغط على البطن."
        : "فعّل تمارين البلانك وجسر الأرداف 3 مرات أسبوعياً.",
    });
  }
  if (needsAttention(byKey, ["knees"])) {
    list.push({
      areaAr: "ثبات الركبة والورك الجانبي",
      reasonAr: "تحسين محاذاة الساقين ومنع ميلان الركبة للداخل.",
      actionAr: "أضف تمارين تفعيل الورك الجانبي قبل السكوات واللانجز.",
    });
  }
  if (list.length < MAX_PRIORITIES) {
    list.push({
      areaAr:
        gender === "female" ? "تناسق الجزء السفلي وشدّ القوام" : "بناء الإطار العلوي وتوازن القوة",
      reasonAr: "تعزيز التناسق العضلي العام ورفع معدل الحرق اليومي.",
      actionAr: "التزم بإيقاع 3-1-1 مع تدرّج أسبوعي في الجولات.",
    });
  }
  return list.slice(0, MAX_PRIORITIES);
}
