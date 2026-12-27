import "server-only";
import {
  LINK_CLAIM_LIMIT,
  LINK_SEND_LIMITS,
  TRIAL_LINK_LIMITS,
  TRIAL_LINKS_SITE_PER_DAY,
} from "@/config/auth-limits";
import { addressSubject } from "../http/client-ip";
import { logger } from "../logger";
import { consumeLimits, type LimitOutcome, type LimitStep } from "../rate-limit/shared";

/** `unavailable`: تعطّل المحدِّد أو غاب مفتاحه. يُقارن بـ`"allowed"` صراحة: كل قيمة هنا نص غير فارغ. */
export type SignInDecision = "allowed" | "limited" | "unavailable";

function decision(outcome: LimitOutcome): SignInDecision {
  if (outcome.allowed) return "allowed";
  return outcome.scope === null ? "unavailable" : "limited";
}

function linkSteps(address: string, email: string): LimitStep[] {
  return [
    { rule: LINK_SEND_LIMITS.ipWindow, subject: address },
    { rule: LINK_SEND_LIMITS.ipDay, subject: address },
    { rule: LINK_SEND_LIMITS.pairDay, subject: address, account: email },
    { rule: LINK_SEND_LIMITS.emailWindow, subject: email },
    { rule: LINK_SEND_LIMITS.emailDay, subject: email },
  ];
}

/** طلب رابط دخول يلا ستارت: العنوان، ثم البريد من هذا العنوان، ثم البريد كله (موحَّدًا)، قبل البحث عن الاشتراك وعلى كل بريد. */
export async function allowSignInLink(ip: string, email: string): Promise<SignInDecision> {
  return decision(await consumeLimits(linkSteps(addressSubject(ip), email)));
}

const GMAIL = new Set(["gmail.com", "googlemail.com"]);

/**
 * صندوق البريد الذي تصل إليه صيغ العنوان كلها: بلا ما بعد «+»، وبلا نقاط في Gmail. لبصمة الحد وحدها: لا يُرسل إليه
 * ولا يُحفظ، وتجربة واحدة لكل بريد تبقى على العنوان كما كُتب (القرار 184).
 */
export function mailboxSubject(email: string): string {
  const at = email.lastIndexOf("@");
  const [local, domain] = [email.slice(0, at), email.slice(at + 1)];
  const mailbox = local.replace(/(?<=.)\+.*$/u, "");
  return GMAIL.has(domain) ? `${mailbox.replaceAll(".", "")}@gmail.com` : `${mailbox}@${domain}`;
}

/**
 * طلب رابط تجربة: حدوده وحدها، على صندوق البريد لا نصه. هي أضيق من حدود رابط الدخول، ومنفصلة عنها فلا يستهلك طلب
 * تجربة من حصة دخول المشترك. حد الموقع آخرها، فلا يستهلكه طلب مرفوض، وبلوغه يُسجَّل مرة: بعده لا تخرج رسالة تجربة
 * حتى تنتهي نافذته.
 */
export async function allowTrialLink(ip: string, email: string): Promise<SignInDecision> {
  const [address, mailbox] = [addressSubject(ip), mailboxSubject(email)];
  const outcome = await consumeLimits([
    { rule: TRIAL_LINK_LIMITS.ipDay, subject: address },
    { rule: TRIAL_LINK_LIMITS.mailboxDay, subject: mailbox },
    { rule: TRIAL_LINK_LIMITS.siteDay, subject: "site" },
  ]);
  if (outcome.allowed && outcome.leases.at(-1)?.exhausted === true) {
    logger.error("online.trial_link_site_cap_reached", { limit: TRIAL_LINKS_SITE_PER_DAY });
  }
  return decision(outcome);
}

/** استعمال رابط الدخول من هذا العنوان. الرابط نفسه 32 بايتًا عشوائيًا ويُستهلك مرة. */
export async function allowSignInClaim(ip: string): Promise<SignInDecision> {
  return decision(await consumeLimits([{ rule: LINK_CLAIM_LIMIT, subject: addressSubject(ip) }]));
}
