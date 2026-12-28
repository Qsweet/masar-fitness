import "server-only";
import {
  claimTrialPassUnderCap,
  findTrialPass,
  oldestClubId,
  storeContactLeadUnderCap,
  type LeadDailyCap,
  type TrialPass,
} from "@masar/db";
import { trialPassCode, type Attribution, type LeadKind } from "@masar/domain";
import {
  LEAD_DAILY_CAP_LOG_INTERVAL_MS,
  LEAD_DAILY_CAP_PER_CLUB,
  LEAD_DAILY_CAP_WINDOW_MS,
} from "@/config/leads";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { getDb } from "../db";
import { logger } from "../logger";
import { checkMessage } from "./check-message";
import {
  parseContactLead,
  parseTrialLead,
  type ContactLead,
  type LeadRejection,
  type TrialLead,
} from "./schema";
import { reserveLeadAddress, reserveLeadMobile } from "./throttle";

/**
 * ما يراه الزائر (قرار المالك 2026-12-25: تجربة واحدة لكل جوال، والتذكرة سبعة أيام):
 * `issued` تذكرة جديدة حُفظت، `existing` تذكرته المحفوظة نفسها، `expired` له تذكرة انتهت فلا رمز،
 * `unsaved` لم يُحفظ شيء (حد، عطل، سقف) فلا رمز يدّعي تسجيلًا لا يجده الاستقبال: يكمل عبر واتساب.
 */
export type TrialPassResult =
  | {
      readonly ok: true;
      readonly status: "issued" | "existing";
      readonly code: string;
      /** يوم نهاية الصلاحية بتقويم النادي (‎YYYY-MM-DD‎)، بلا وقت: لا يُفصح عن لحظة الطلب. */
      readonly expiresOn: string;
    }
  | { readonly ok: true; readonly status: "expired" | "unsaved" }
  | { readonly ok: false; readonly reason: LeadRejection };

/**
 * لماذا لم يُحفظ صف، بحدث ثابت لكل سبب (للسجل والتنبيه)، بلا اسم ولا جوال ولا نص مما كُتب:
 * `lead.rejected` شكل لا يصدر عن النموذج، `lead.rate_limited` حدٌّ بُلغ، `lead.limiter_unavailable` المحدِّد
 * تعطّل (خطأ عندنا)، `lead.no_club` لا نادٍ في القاعدة، و`lead.save_failed` عطل الكتابة.
 */
type Skip = "rejected" | "rate_limited" | "limiter_unavailable" | "no_club" | "daily_cap_reached";

let capLoggedAt = 0;

function skipped(kind: LeadKind, reason: Skip): null {
  const event = `lead.${reason}`;
  if (reason === "daily_cap_reached") {
    // مرة في الساعة على الأكثر: الإغراق الذي بلغ السقف لا يغرق السجل أيضًا
    const now = Date.now();
    if (now - capLoggedAt >= LEAD_DAILY_CAP_LOG_INTERVAL_MS) {
      capLoggedAt = now;
      logger.error(event, { kind });
    }
  } else if (reason === "limiter_unavailable" || reason === "no_club") {
    logger.error(event, { kind });
  } else {
    logger.warn(event, { kind });
  }
  return null;
}

/** يعيد عدّاد سجل السقف: للاختبارات وحدها. */
export function resetDailyCapLogForTests(): void {
  capLoggedAt = 0;
}

type Decision = Awaited<ReturnType<typeof reserveLeadAddress>>;

function refused(kind: LeadKind, decision: Decision): null {
  return skipped(kind, decision === "limited" ? "rate_limited" : "limiter_unavailable");
}

interface SaveContext {
  readonly clubId: string;
  readonly now: Date;
  readonly cap: LeadDailyCap;
}

/** `context` ومعه حملة الزائر: تُحفظ مع طلبه (القرار 208). */
type LeadContext = SaveContext & { readonly attribution: Attribution | null };

/**
 * حدّا العنوان ثم النادي ثم `work`. لا يرمي أبدًا: أي عطل يُسجَّل بنوع الخطأ ورمزه فقط (رسائل محوّل القاعدة قد
 * تحمل ما كُتب)، والزائر يكمل عبر واتساب (القرار 162). null: لم يُحفظ شيء ولا تذكرة تُعرض.
 */
async function saveQuietly<T>(
  kind: LeadKind,
  ip: string,
  work: (context: SaveContext) => Promise<T | null>,
): Promise<T | null> {
  try {
    const now = new Date();
    const address = await reserveLeadAddress(ip, now);
    if (address !== "allowed") {
      return refused(kind, address);
    }
    const clubId = await oldestClubId(getDb());
    if (clubId === null) {
      return skipped(kind, "no_club");
    }
    const since = new Date(now.getTime() - LEAD_DAILY_CAP_WINDOW_MS);
    return await work({ clubId, now, cap: { limit: LEAD_DAILY_CAP_PER_CLUB, since } });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : typeof error;
    const errorCode =
      error instanceof Error && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    logger.error("lead.save_failed", { kind, errorName, errorCode });
    return null;
  }
}

/**
 * من أكمل «اختبر لياقتك» وله تذكرة سابقة مهتم من جديد: يُحفظ استفسارًا ليتصل به الموظف (القرار 195)، تحت حد
 * الجوال نفسه. فشله لا يحجب تذكرته.
 */
async function noteReturn(lead: TrialLead, context: LeadContext): Promise<void> {
  if (lead.check === null) {
    return;
  }
  const { name, mobile, locale } = lead;
  const message = checkMessage(lead.check);
  try {
    await storeContact({ name, mobile, locale, interest: "membership", message }, context);
  } catch (error) {
    logger.error("lead.save_failed", {
      kind: "contact",
      errorName: error instanceof Error ? error.name : typeof error,
    });
  }
}

/**
 * تذكرة الجوال المحفوظة تُقرأ قبل حد الجوال: من له تذكرة يراها ولو بلغ جواله حد الحفظ، فلا يُقال له «لم تصدر
 * تذكرة» وهي صادرة. بلا تذكرة: حد الجوال ثم الإدراج تحت السقف اليومي.
 */
async function passFor(lead: TrialLead, context: LeadContext): Promise<TrialPass | null> {
  const db = getDb();
  const { clubId, now, cap, attribution } = context;
  const held = await findTrialPass(db, clubId, lead.mobile);
  if (held !== null) {
    await noteReturn(lead, context);
    return held;
  }
  const mobile = await reserveLeadMobile(lead.mobile, now);
  if (mobile !== "allowed") {
    return refused("trial", mobile);
  }
  const { check, ...form } = lead;
  const message = check === null ? null : checkMessage(check);
  const input = { ...form, message, clubId, code: trialPassCode(lead.mobile), now, attribution };
  return (await claimTrialPassUnderCap(db, input, cap)) ?? skipped("trial", "daily_cap_reached");
}

/** يوم بتقويم النادي ‎YYYY-MM-DD‎. */
function clubDay(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: CLUB_TIME_ZONE }).format(instant);
}

/**
 * تذكرة التجربة: الخادم يتحقق، ثم يرجع تذكرة الجوال المحفوظة أو يصدر واحدة ويحفظها قبل أن يرجعها. الجوال
 * غير الصالح يُرفض. ما لم يُحفظ لا يرجع رمزًا: الاستقبال لا يجد ما لم يُكتب. لا يخرج من الصف المحفوظ إلا
 * الرمز (وهو مشتق من الجوال المكتوب) ويوم نهاية الصلاحية: لا اسم ولا هدف ولا وقت.
 */
export async function captureTrialLead(
  raw: unknown,
  ip: string,
  attribution: Attribution | null = null,
): Promise<TrialPassResult> {
  const parsed = parseTrialLead(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const lead = parsed.value;
  const pass = await saveQuietly("trial", ip, (context) =>
    passFor(lead, { ...context, attribution }),
  );
  if (pass === null) {
    return { ok: true, status: "unsaved" };
  }
  if (pass.expiresAt.getTime() <= Date.now()) {
    return { ok: true, status: "expired" };
  }
  const issued = "status" in pass && pass.status === "issued";
  return {
    ok: true,
    status: issued ? "issued" : "existing",
    code: pass.code,
    expiresOn: clubDay(pass.expiresAt),
  };
}

async function storeContact(
  lead: ContactLead,
  context: LeadContext,
): Promise<{ id: string } | null> {
  if (lead.mobile !== null) {
    const mobile = await reserveLeadMobile(lead.mobile, context.now);
    if (mobile !== "allowed") {
      return refused("contact", mobile);
    }
  }
  const { clubId, now, cap, attribution } = context;
  const stored = await storeContactLeadUnderCap(
    getDb(),
    { ...lead, clubId, now, attribution },
    cap,
  );
  return stored ?? skipped("contact", "daily_cap_reached");
}

/** الاستفسار: يُحفظ إن صلح، ولا يرجع للمتصفح شيء: الزائر يذهب إلى واتساب في كل حال. */
export async function captureContactLead(
  raw: unknown,
  ip: string,
  attribution: Attribution | null = null,
): Promise<boolean> {
  const parsed = parseContactLead(raw);
  if (!parsed.ok) {
    skipped("contact", "rejected");
    return false;
  }
  const lead = parsed.value;
  return (
    (await saveQuietly("contact", ip, (context) =>
      storeContact(lead, { ...context, attribution }),
    )) !== null
  );
}
