import "server-only";
import { randomUUID } from "node:crypto";
import { parsePlainDate, type PlainDate } from "@masar/domain";
import { z } from "zod";
import type { Locale } from "@/i18n/locales";
import { logger } from "@/server/logger";
import { crmTarget, signCrmBody, type CrmTarget } from "./dispatch";

/**
 * سؤال نادارو عن المشترك وإرسال رمز دخوله من واتساب النادي (القرار 219، docs/CRM_LINK.md). تنبيهات الأقساط في
 * club-notice.ts. العنوان والسر هما
 * إعداد الربط نفسه، فلا إعداد جديد على الخادم. لا اسم ولا رقم ولا رمز في السجل.
 */
const HOOK_FILE = "website_hook.php";
const MEMBER_FILE = "website_member.php";
const CHECK_TIMEOUT_MS = 4_000;
/** إرسال واتساب أبطأ من القراءة، ويجري بعد الرد على الطالب. */
const CODE_TIMEOUT_MS = 20_000;
const MS_PER_SECOND = 1000;

const answerSchema = z.object({
  ok: z.literal(true),
  active: z.boolean(),
  until: z.string().nullable(),
});

/** عنوان السؤال من عنوان الأحداث، أو null: الربط مطفأ أو إعداده ناقص أو عنوانه غير المعروف. */
export function memberTarget(): CrmTarget | null {
  try {
    const target = crmTarget(process.env);
    return target?.url.endsWith(`/${HOOK_FILE}`) === true
      ? { ...target, url: target.url.slice(0, -HOOK_FILE.length) + MEMBER_FILE }
      : null;
  } catch {
    logger.error("crm.member_link_misconfigured");
    return null;
  }
}

export function clubLinkConfigured(): boolean {
  return memberTarget() !== null;
}

export interface ClubRequest {
  readonly id: string;
  readonly event: string;
  readonly data: Readonly<Record<string, string>>;
}

/** طلب موقَّع إلى نادارو. يرمي خطأ `fetch` كما هو. */
export function postToClub(
  target: CrmTarget,
  request: ClubRequest,
  timeoutMs: number,
): Promise<Response> {
  const body = JSON.stringify(request);
  const timestamp = String(Math.floor(Date.now() / MS_PER_SECOND));
  return fetch(target.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Masar-Timestamp": timestamp,
      "X-Masar-Signature": signCrmBody(target.secret, timestamp, body),
    },
    body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function ask(event: string, data: Record<string, string>, timeoutMs: number) {
  const target = memberTarget();
  if (target === null) {
    return null;
  }
  try {
    const response = await postToClub(target, { id: randomUUID(), event, data }, timeoutMs);
    if (!response.ok) {
      await response.body?.cancel();
      logger.warn("crm.member_link_refused", { event, status: response.status });
      return null;
    }
    return (await response.json()) as unknown;
  } catch {
    logger.warn("crm.member_link_failed", { event });
    return null;
  }
}

export type ClubMemberAnswer =
  | { readonly kind: "answered"; readonly until: PlainDate | null }
  | { readonly kind: "unavailable" };

const UNAVAILABLE = { kind: "unavailable" } as const;

/** هل صاحب الجوال مشترك الآن، وآخر يوم في اشتراكه؟ أي رد غير مفهوم يُعد «تعذّر» لا «ليس مشتركًا». */
export async function askClubMember(phoneE164: string): Promise<ClubMemberAnswer> {
  const parsed = answerSchema.safeParse(
    await ask("member.check", { mobile: phoneE164 }, CHECK_TIMEOUT_MS),
  );
  if (!parsed.success) {
    return UNAVAILABLE;
  }
  const { active, until } = parsed.data;
  if (!active) {
    return { kind: "answered", until: null };
  }
  const date = until === null ? null : parsePlainDate(until);
  return date?.ok === true ? { kind: "answered", until: date.value } : UNAVAILABLE;
}

/** يرسل رمز الدخول من واتساب النادي. false: لم يُؤكد الإرسال. */
export async function sendClubCode(
  phoneE164: string,
  code: string,
  locale: Locale,
): Promise<boolean> {
  const sent = await ask("member.code", { mobile: phoneE164, code, locale }, CODE_TIMEOUT_MS);
  return sent !== null;
}
