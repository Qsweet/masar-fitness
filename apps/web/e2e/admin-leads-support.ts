import { claimTrialPass, storeContactLead, type Db } from "@masar/db";
import { parseSaudiMobile, trialPassCode } from "@masar/domain";
import { randomE164 } from "./admin-sales-support";
import type { Club } from "./admin-support";

/** طلبات زوار للاختبار بطبقة الحفظ نفسها (القرار 162). قيم اختبار لا بيانات حقيقية. */
export interface SeededLead {
  readonly id: string;
  readonly name: string;
  readonly mobile: string;
  readonly code: string;
}

export async function seedTrialLead(
  db: Db,
  club: Club,
  name = "خالد العتيبي",
): Promise<SeededLead> {
  const parsed = parseSaudiMobile(randomE164());
  if (!parsed.ok) {
    throw new Error("test mobile is not a Saudi mobile");
  }
  const mobile = parsed.value;
  const code = trialPassCode(mobile);
  const { id } = await claimTrialPass(db, {
    clubId: club.id,
    name,
    mobile,
    locale: "ar",
    goal: "muscle",
    slot: "evening",
    code,
    now: new Date(),
  });
  return { id, name, mobile, code };
}

export async function seedContactLead(db: Db, club: Club, name = "سارة الحربي"): Promise<string> {
  const { id } = await storeContactLead(db, {
    clubId: club.id,
    name,
    mobile: null,
    locale: "ar",
    interest: "swimming",
    message: "متى أوقات المسبح؟",
    now: new Date(),
  });
  return id;
}
