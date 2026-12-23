import "server-only";
import { redirect } from "next/navigation";
import { readPortal } from "./portal";

type Portal = Awaited<ReturnType<typeof readPortal>>;

/**
 * حارس كل إجراء يصف تمرينًا أو يسجّله: عضو باشتراك مفتوح اجتاز بوابة السلامة (القرار 142)، وإلا `null`.
 * كتابات الملف المشفّر (المسوحات) تمر عبر `patchTrainingMeta` الذي يعيد الفحص على الصف نفسه قبل الكتابة.
 */
export async function readTrainingPortal(): Promise<Portal | null> {
  const portal = await readPortal();
  return portal.clearance === "cleared" ? portal : null;
}

/** للنماذج: يعيد غير المجتاز إلى شاشة اليوم، وفيها بطاقة تشرح المطلوب. */
export async function requireTrainingPortal(): Promise<Portal> {
  return (await readTrainingPortal()) ?? redirect("/online/today");
}
