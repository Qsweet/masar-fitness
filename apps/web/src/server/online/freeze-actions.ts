"use server";

import { endDigitalEnrollmentFreeze, startDigitalEnrollmentFreeze } from "@masar/db";
import { parseDigitalFreezeDays } from "@masar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "../db";
import { requireMember } from "./auth";
import { patchAccountMeta } from "./profile-writer";

const ACCOUNT_PATH = "/online/account";

function finish(notice: "frozen" | "resumed" | "saved" | "unavailable"): never {
  // شريط البوابة وكل شاشاتها تتبع حالة التجميد
  revalidatePath("/online", "layout");
  redirect(`${ACCOUNT_PATH}?notice=${notice}`);
}

/** التجميد الوحيد للاشتراك: 7 أو 14 يومًا (القرار 138). القاعدة والمحفّز يمنعان الثاني لا الواجهة وحدها. */
export async function startFreezeAction(form: FormData): Promise<void> {
  const { orderId } = await requireMember();
  const raw = form.get("days");
  const requestedDays = typeof raw === "string" ? parseDigitalFreezeDays(raw) : null;
  if (requestedDays === null || form.get("confirm") !== "yes") finish("unavailable");
  const result = await startDigitalEnrollmentFreeze(getDb(), {
    orderId,
    requestedDays,
    now: new Date(),
  });
  finish(result.ok ? "frozen" : "unavailable");
}

export async function resumeFreezeAction(): Promise<void> {
  const { orderId } = await requireMember();
  const result = await endDigitalEnrollmentFreeze(getDb(), { orderId, now: new Date() });
  finish(result.ok ? "resumed" : "unavailable");
}

/** يغلق طلب تجميد من الكود القديم في الملف المشفّر. لا أثر له على الوصول ولا على نهاية الاشتراك. */
export async function closeLegacyFreezeAction(): Promise<void> {
  const saved = await patchAccountMeta((existing) => ({
    ...existing,
    freezeRequest: existing.freezeRequest && {
      ...existing.freezeRequest,
      dismissedAtIso: new Date().toISOString(),
    },
  }));
  finish(saved ? "saved" : "unavailable");
}
