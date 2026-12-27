import "server-only";
import { findComplaintProgress, oldestClubId, submitComplaint } from "@masar/db";
import { clubToday } from "@/components/home/hours-view";
import {
  COMPLAINT_DAILY_CAP,
  COMPLAINT_DAILY_CAP_WINDOW_MS,
  COMPLAINT_RATE_LIMITS as LIMITS,
  COMPLAINT_TRAP_FIELD,
} from "@/config/complaints";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/locales";
import { getDb } from "../db";
import { addressSubject } from "../http/client-ip";
import { logger } from "../logger";
import { consumeLimits, limitRefusal, type LimitStep } from "../rate-limit/shared";
import type {
  ComplaintError,
  ComplaintFormState,
  ComplaintProgressView,
  TrackFormState,
} from "./form-state";
import {
  parseComplaint,
  parseTrack,
  readComplaintValues,
  readTrackValues,
  type ComplaintDraft,
} from "./schema";

/**
 * استلام الشكوى ومتابعتها (القرار 185). السجل حدث ثابت بلا أي مما كُتب: لا نص ولا اسم ولا جوال ولا رقم
 * مرجعي. ما لم يُحفظ يُقال لصاحبه صراحةً، ولا رقم مرجعي بلا صف محفوظ.
 */
type Step = "submit" | "track";
type Outcome = { readonly reference: string } | { readonly error: ComplaintError };

const ERRORS = {
  submit: { short: "limited", daily: "limited_daily", unavailable: "unsaved" },
  track: { short: "track_limited", daily: "track_limited", unavailable: "track_failed" },
} as const;

/** نوع الخطأ ورمزه وحدهما: رسائل محوّل القاعدة قد تحمل ما كُتب. */
function logFailure(step: Step, error: unknown): void {
  const errorName = error instanceof Error ? error.name : typeof error;
  const errorCode =
    error instanceof Error && "code" in error && typeof error.code === "string"
      ? error.code
      : undefined;
  logger.error("complaint.failed", { step, errorName, errorCode });
}

/** يحجز المحاولة على كل الحدود معًا، أو يرجع ما يُقال لصاحبها: حد يومي لا يقول «بعد عشر دقائق». */
async function refusalOf(
  step: Step,
  limits: readonly LimitStep[],
  now: Date,
): Promise<ComplaintError | null> {
  const outcome = await consumeLimits(limits, now);
  if (outcome.allowed) {
    return null;
  }
  const refusal = limitRefusal(outcome.scope);
  if (refusal === "unavailable") {
    logger.error("complaint.limiter_unavailable", { step });
  } else {
    logger.warn("complaint.rate_limited", { step, refusal });
  }
  return ERRORS[step][refusal];
}

async function save(draft: ComplaintDraft, locale: "ar" | "en", ip: string): Promise<Outcome> {
  const now = new Date();
  const address = addressSubject(ip);
  const limits = [
    { rule: LIMITS.submitIp, subject: address },
    { rule: LIMITS.submitIpDay, subject: address },
    { rule: LIMITS.submitMobile, subject: draft.mobile },
    { rule: LIMITS.submitMobileDay, subject: draft.mobile },
  ];
  const refusal = await refusalOf("submit", limits, now);
  if (refusal !== null) {
    return { error: refusal };
  }
  const clubId = await oldestClubId(getDb());
  if (clubId === null) {
    logger.error("complaint.no_club", {});
    return { error: "unsaved" };
  }
  const since = new Date(now.getTime() - COMPLAINT_DAILY_CAP_WINDOW_MS);
  const cap = { limit: COMPLAINT_DAILY_CAP, since };
  const reference = await submitComplaint(getDb(), { ...draft, clubId, locale, now }, cap);
  if (reference === null) {
    logger.error("complaint.daily_cap_reached", {});
    return { error: "limited_daily" };
  }
  return { reference };
}

function trapped(formData: FormData): boolean {
  const value = formData.get(COMPLAINT_TRAP_FIELD);
  return value !== null && value !== "";
}

/** لا يرمي: أي عطل يصير «لم يصلنا شيء» وتبقى القيم في الحقول. */
export async function receiveComplaint(
  formData: FormData,
  ip: string,
): Promise<ComplaintFormState> {
  const values = readComplaintValues(formData);
  const failed = (errors: ComplaintFormState["errors"]) => ({ values, errors, reference: null });
  if (trapped(formData)) {
    logger.warn("complaint.trapped", {});
    return failed({ form: "unsaved" });
  }
  const parsed = parseComplaint(values);
  if (!parsed.ok) {
    return failed(parsed.errors);
  }
  const typedLocale = formData.get("locale");
  const locale =
    typeof typedLocale === "string" && isLocale(typedLocale) ? typedLocale : DEFAULT_LOCALE;
  try {
    const saved = await save(parsed.value, locale, ip);
    return "error" in saved
      ? failed({ form: saved.error })
      : { values, errors: {}, reference: saved.reference };
  } catch (error) {
    logFailure("submit", error);
    return failed({ form: "unsaved" });
  }
}

async function progressOf(
  key: { readonly reference: string; readonly mobile: ComplaintDraft["mobile"] },
  ip: string,
): Promise<ComplaintProgressView | ComplaintError> {
  const now = new Date();
  const limits = [{ rule: LIMITS.trackIp, subject: addressSubject(ip) }];
  const refusal = await refusalOf("track", limits, now);
  if (refusal !== null) {
    return refusal;
  }
  const clubId = await oldestClubId(getDb());
  const { reference, mobile } = key;
  const found =
    clubId === null ? null : await findComplaintProgress(getDb(), { clubId, reference, mobile });
  if (found === null) {
    return "not_found";
  }
  return {
    status: found.status,
    sentOn: clubToday(found.createdAt),
    updatedOn: clubToday(found.statusChangedAt),
  };
}

/** رقم مجهول، ورقم صحيح بجوال غيره: الجواب نفسه حرفًا، والحد نفسه. */
export async function trackComplaint(formData: FormData, ip: string): Promise<TrackFormState> {
  const values = readTrackValues(formData);
  const parsed = parseTrack(values);
  if (!parsed.ok) {
    return { values, errors: parsed.errors, progress: null };
  }
  try {
    const progress = await progressOf(parsed, ip);
    return typeof progress === "string"
      ? { values, errors: { form: progress }, progress: null }
      : { values, errors: {}, progress };
  } catch (error) {
    logFailure("track", error);
    return { values, errors: { form: "track_failed" }, progress: null };
  }
}
