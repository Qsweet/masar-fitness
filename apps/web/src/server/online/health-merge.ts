import type { FemaleStage } from "@masar/domain";
import type { Answers } from "@/features/online/model";

/** ما يحكم التمرين والوجبات من ملف واحد. */
export interface HealthDeclaration {
  readonly answers: Answers;
  readonly femaleStage: FemaleStage | undefined;
}

/** من الأخف إلى الأشد. قيمة خارج القائمة أخف من كل ما فيها. */
const SCREENING_ORDER = {
  safety: ["لا", "أفضل عدم الإجابة", "نعم"],
  pregnancy: ["none", "undisclosed", "postpartum", "pregnant"],
  allergy: ["لا", "غير متأكد", "نعم"],
  intolerance: ["لا", "غير متأكد", "نعم"],
} as const satisfies Partial<Record<keyof Answers, readonly string[]>>;
const STAGE_ORDER: readonly FemaleStage[] = ["standard", "postpartum_nursing", "pregnant"];

function stricter<T>(order: readonly unknown[], own: T | undefined, other: T | undefined) {
  return order.indexOf(other) > order.indexOf(own) ? other : (own ?? other);
}

function foods(value: string | string[] | undefined): string[] {
  return Array.isArray(value) ? value : [];
}

/**
 * الحالة الأشد من ملفين (القرار 180): تُحفظ الموانع، وتُحذف إجابتا السلامة والحمل السليمتان ليُسأل عنهما من جديد.
 * جنس مختلف في الملفين يُسأل عنه أيضًا. المستدعي يمسح وقت إكمال الاستبيان، فلا تمرين ولا وجبات قبل إعادته.
 */
export function stricterHealth(own: HealthDeclaration, other: HealthDeclaration) {
  const pick = (key: keyof typeof SCREENING_ORDER) =>
    stricter(SCREENING_ORDER[key], own.answers[key], other.answers[key]);
  const [safety, pregnancy] = [pick("safety"), pick("pregnancy")];
  const [ownSex, otherSex] = [own.answers.sex, other.answers.sex];
  const avoid = [...new Set([...foods(own.answers.avoid), ...foods(other.answers.avoid)])];
  return {
    safety: safety === SCREENING_ORDER.safety[0] ? undefined : safety,
    pregnancy: pregnancy === SCREENING_ORDER.pregnancy[0] ? undefined : pregnancy,
    allergy: pick("allergy"),
    intolerance: pick("intolerance"),
    sex: ownSex && otherSex && ownSex !== otherSex ? undefined : (ownSex ?? otherSex),
    avoid: avoid.length > 0 ? avoid : (own.answers.avoid ?? other.answers.avoid),
    femaleStage: stricter(STAGE_ORDER, own.femaleStage, other.femaleStage),
  };
}

export function isStricterStage(next: FemaleStage, stored: FemaleStage | undefined): boolean {
  return STAGE_ORDER.indexOf(next) > STAGE_ORDER.indexOf(stored ?? "standard");
}
