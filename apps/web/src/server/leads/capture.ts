import "server-only";
import { oldestClubId, storeContactLead, storeTrialLead } from "@masar/db";
import { trialPassCode, type LeadKind } from "@masar/domain";
import { getDb } from "../db";
import { logger } from "../logger";
import { parseContactLead, parseTrialLead, type LeadRejection } from "./schema";
import { reserveLeadSubmit } from "./throttle";

export type TrialPassResult =
  | { readonly ok: true; readonly code: string }
  | { readonly ok: false; readonly reason: LeadRejection };

/**
 * لماذا لم يُحفظ صف، بحدث ثابت لكل سبب (للسجل والتنبيه)، بلا اسم ولا جوال ولا نص مما كُتب:
 * `lead.rejected` شكل لا يصدر عن النموذج، `lead.rate_limited` حدٌّ بُلغ، `lead.limiter_unavailable` المحدِّد
 * تعطّل (خطأ عندنا)، `lead.no_club` لا نادٍ في القاعدة، و`lead.save_failed` عطل الكتابة.
 */
type Skip = "rejected" | "rate_limited" | "limiter_unavailable" | "no_club";

function skipped(kind: LeadKind, reason: Skip): false {
  const event = `lead.${reason}`;
  if (reason === "limiter_unavailable" || reason === "no_club") {
    logger.error(event, { kind });
  } else {
    logger.warn(event, { kind });
  }
  return false;
}

/**
 * الحد ثم النادي ثم الحفظ. لا يرمي أبدًا: أي عطل يُسجَّل بنوع الخطأ ورمزه فقط (رسائل محوّل القاعدة قد تحمل
 * ما كُتب)، والزائر يكمل إلى رمزه أو واتساب (القرار 162).
 */
async function saveQuietly(
  kind: LeadKind,
  ip: string,
  mobile: string | null,
  store: (clubId: string, now: Date) => Promise<unknown>,
): Promise<boolean> {
  try {
    const now = new Date();
    const decision = await reserveLeadSubmit(ip, mobile, now);
    if (decision !== "allowed") {
      return skipped(kind, decision === "limited" ? "rate_limited" : "limiter_unavailable");
    }
    const clubId = await oldestClubId(getDb());
    if (clubId === null) {
      return skipped(kind, "no_club");
    }
    await store(clubId, now);
    return true;
  } catch (error) {
    const errorName = error instanceof Error ? error.name : typeof error;
    const errorCode =
      error instanceof Error && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    logger.error("lead.save_failed", { kind, errorName, errorCode });
    return false;
  }
}

/**
 * تذكرة التجربة: الخادم يتحقق ويصدر الرمز ويحفظه قبل أن يرجعه. الجوال غير الصالح يُرفض (لا رمز يطابقه
 * الاستقبال بلا جوال). فشل الحفظ لا يحجب الرمز عن الزائر.
 */
export async function captureTrialLead(raw: unknown, ip: string): Promise<TrialPassResult> {
  const parsed = parseTrialLead(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const { mobile, ...lead } = parsed.value;
  const code = trialPassCode(mobile);
  await saveQuietly("trial", ip, mobile, (clubId, now) =>
    storeTrialLead(getDb(), { ...lead, mobile, clubId, code, now }),
  );
  return { ok: true, code };
}

/** الاستفسار: يُحفظ إن صلح، ولا يرجع للمتصفح شيء: الزائر يذهب إلى واتساب في كل حال. */
export async function captureContactLead(raw: unknown, ip: string): Promise<boolean> {
  const parsed = parseContactLead(raw);
  if (!parsed.ok) {
    return skipped("contact", "rejected");
  }
  const lead = parsed.value;
  return saveQuietly("contact", ip, lead.mobile, (clubId, now) =>
    storeContactLead(getDb(), { ...lead, clubId, now }),
  );
}
