import "server-only";
import {
  claimTrialPass,
  countLeadsSince,
  findTrialPass,
  oldestClubId,
  storeContactLead,
  type TrialPass,
} from "@masar/db";
import { trialPassCode, type LeadKind } from "@masar/domain";
import { LEAD_DAILY_CAP_PER_CLUB, LEAD_DAILY_CAP_WINDOW_MS } from "@/config/leads";
import { getDb } from "../db";
import { logger } from "../logger";
import { parseContactLead, parseTrialLead, type LeadRejection, type TrialLead } from "./schema";
import { reserveLeadSubmit } from "./throttle";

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
      /** نهاية الصلاحية بصيغة ISO. */
      readonly expiresAt: string;
    }
  | { readonly ok: true; readonly status: "expired" | "unsaved" }
  | { readonly ok: false; readonly reason: LeadRejection };

/**
 * لماذا لم يُحفظ صف، بحدث ثابت لكل سبب (للسجل والتنبيه)، بلا اسم ولا جوال ولا نص مما كُتب:
 * `lead.rejected` شكل لا يصدر عن النموذج، `lead.rate_limited` حدٌّ بُلغ، `lead.limiter_unavailable` المحدِّد
 * تعطّل (خطأ عندنا)، `lead.no_club` لا نادٍ في القاعدة، و`lead.save_failed` عطل الكتابة.
 */
type Skip = "rejected" | "rate_limited" | "limiter_unavailable" | "no_club" | "daily_cap_reached";
const OUR_FAULT: readonly Skip[] = ["limiter_unavailable", "no_club", "daily_cap_reached"];

function skipped(kind: LeadKind, reason: Skip): null {
  const event = `lead.${reason}`;
  if (OUR_FAULT.includes(reason)) {
    logger.error(event, { kind });
  } else {
    logger.warn(event, { kind });
  }
  return null;
}

/** السقف اليومي للنادي: حاجز إغراق يُفحص قبل كل كتابة. */
async function underDailyCap(clubId: string, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - LEAD_DAILY_CAP_WINDOW_MS);
  return (await countLeadsSince(getDb(), clubId, since)) < LEAD_DAILY_CAP_PER_CLUB;
}

interface SaveContext {
  readonly clubId: string;
  readonly now: Date;
  /** false: بُلغ السقف اليومي؛ القراءة مسموحة والكتابة لا. */
  readonly mayWrite: boolean;
}

/**
 * الحد ثم النادي ثم الحفظ. لا يرمي أبدًا: أي عطل يُسجَّل بنوع الخطأ ورمزه فقط (رسائل محوّل القاعدة قد تحمل
 * ما كُتب)، والزائر يكمل عبر واتساب (القرار 162). null: لم يُحفظ شيء.
 */
async function saveQuietly<T>(
  kind: LeadKind,
  ip: string,
  mobile: string | null,
  store: (context: SaveContext) => Promise<T | null>,
): Promise<T | null> {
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
    const mayWrite = await underDailyCap(clubId, now);
    const stored = await store({ clubId, now, mayWrite });
    return stored ?? skipped(kind, "daily_cap_reached");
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

type FoundPass = TrialPass & { readonly status?: "issued" | "existing" };

/** تذكرة الجوال المحفوظة إن وُجدت (ولو بُلغ السقف: قراءة لا كتابة)، وإلا تذكرة جديدة ما دام السقف يسمح. */
function passFor(lead: TrialLead, context: SaveContext): Promise<FoundPass | null> {
  const db = getDb();
  const { clubId, now } = context;
  if (!context.mayWrite) {
    return findTrialPass(db, clubId, lead.mobile);
  }
  return claimTrialPass(db, { ...lead, clubId, code: trialPassCode(lead.mobile), now });
}

/**
 * تذكرة التجربة: الخادم يتحقق، ثم يرجع تذكرة الجوال المحفوظة أو يصدر واحدة ويحفظها قبل أن يرجعها. الجوال
 * غير الصالح يُرفض. ما لم يُحفظ لا يرجع رمزًا: الاستقبال لا يجد ما لم يُكتب.
 */
export async function captureTrialLead(raw: unknown, ip: string): Promise<TrialPassResult> {
  const parsed = parseTrialLead(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const lead = parsed.value;
  const pass = await saveQuietly("trial", ip, lead.mobile, (context) => passFor(lead, context));
  if (pass === null) {
    return { ok: true, status: "unsaved" };
  }
  if (pass.expiresAt.getTime() <= Date.now()) {
    return { ok: true, status: "expired" };
  }
  return {
    ok: true,
    status: pass.status === "issued" ? "issued" : "existing",
    code: pass.code,
    expiresAt: pass.expiresAt.toISOString(),
  };
}

/** الاستفسار: يُحفظ إن صلح، ولا يرجع للمتصفح شيء: الزائر يذهب إلى واتساب في كل حال. */
export async function captureContactLead(raw: unknown, ip: string): Promise<boolean> {
  const parsed = parseContactLead(raw);
  if (!parsed.ok) {
    skipped("contact", "rejected");
    return false;
  }
  const lead = parsed.value;
  const stored = await saveQuietly("contact", ip, lead.mobile, ({ clubId, now, mayWrite }) =>
    mayWrite ? storeContactLead(getDb(), { ...lead, clubId, now }) : Promise.resolve(null),
  );
  return stored !== null;
}
