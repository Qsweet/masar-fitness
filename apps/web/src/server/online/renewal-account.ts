import "server-only";
import { digitalFreezeMs, parseFemaleStage, renewedDigitalEnd } from "@masar/domain";
import { getDb } from "../db";
import { currentEnrollment } from "./auth";
import { seedCheckoutProfile } from "./checkout-profile";
import { lockEnrollmentAccess } from "./email-proof";
import { isStricterStage, stricterHealth } from "./health-merge";
import { openProfile, readMemberProfile } from "./profile-reader";
import { protect } from "./vault";

/** ما يعرضه نموذج الشراء لمن له اشتراك مفتوح في هذا المتصفح (القرار 180). */
export type RenewalOffer =
  | { readonly kind: "renews"; readonly email: string; readonly endsAt: Date }
  /** جلسة من كوكي الشراء: البريد لم يثبت، فلا تُضاف مدة إلى حساب لم يثبت صاحبه. */
  | { readonly kind: "prove" };

export async function renewalOffer(accessDays: number): Promise<RenewalOffer | null> {
  const member = await currentEnrollment();
  if (member === null) return null;
  if (!member.sessionByEmail) return { kind: "prove" };
  const endsAt = renewedDigitalEnd(member, digitalFreezeMs(accessDays), new Date());
  return { kind: "renews", email: member.email, endsAt };
}

/** حساب الجلسة إن أثبتت بريده وكتب المشتري البريد نفسه. بريد آخر شراء لغيره، فيبقى مستقلًا. */
export async function accountToRenew(typedEmail: string): Promise<string | null> {
  const member = await currentEnrollment();
  return member?.sessionByEmail && member.email === typedEmail ? member.orderId : null;
}

/**
 * مرحلة حمل أعلنتها المشترِكة في نموذج التجديد: إن كانت أشد من المحفوظ فهي الحاكمة من الآن، ويُعاد فحص السلامة
 * قبل التمرين والوجبات. وما عدا ذلك من النموذج لا يغيّر ملف الحساب.
 */
async function applyDeclaredStage(accountId: string, form: FormData): Promise<void> {
  const raw = form.get("stage");
  if (form.get("gender") !== "female" || typeof raw !== "string") return;
  const femaleStage = parseFemaleStage(raw);
  await getDb().$transaction(async (tx) => {
    await lockEnrollmentAccess(tx, accountId);
    const row = await tx.digitalEnrollment.findUniqueOrThrow({
      where: { orderId: accountId },
      select: { profile: true },
    });
    const { meta, answers } = readMemberProfile(accountId, row.profile);
    if (!isStricterStage(femaleStage, meta.femaleStage)) return;
    const stored = row.profile === null ? {} : openProfile(accountId, row.profile);
    const health = stricterHealth(
      { answers, femaleStage: meta.femaleStage },
      { answers: {}, femaleStage },
    );
    await tx.digitalEnrollment.update({
      where: { orderId: accountId },
      data: {
        surveyCompletedAt: null,
        profileRevision: { increment: 1 },
        // ملف لا يُقرأ لا يُستبدل: البوابة مغلقة بلا استبيان مكتمل
        ...(typeof stored === "object" && stored !== null
          ? { profile: protect({ ...stored, ...health }, `profile:${accountId}`) }
          : {}),
      },
    });
  });
}

/** بيانات نموذج الشراء: تهيئ ملف اشتراك جديد، ولا تغيّر من ملف حساب يُجدَّد إلا ما يشدد السلامة. */
export async function saveCheckoutProfile(
  orderId: string,
  accountId: string | null,
  form: FormData,
): Promise<void> {
  if (accountId === null) await seedCheckoutProfile(orderId, form);
  else await applyDeclaredStage(accountId, form);
}
