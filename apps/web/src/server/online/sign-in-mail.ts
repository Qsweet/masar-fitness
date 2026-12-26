import "server-only";
import type { MessageOutcome } from "@masar/domain";
import { YALLA_SIGNED_CONTRACT_PATH } from "@/config/routes";
import { fill } from "@/i18n/fill";
import { signInMailAr as text } from "@/i18n/dictionaries/sign-in-mail-ar";
import { isResend, mailFrom } from "../messaging/mail-provider";
import { postMessage } from "../messaging/post-message";
import { yallaOrigin } from "../public-origin";
import { CLAIM_MINUTES } from "./claims";

const MAIL_TIMEOUT_MS = 8000;

interface MailLinks {
  readonly activateUrl: string;
  readonly signInUrl: string;
  /** نسخة العقد لطلب وُقّع معه عقد، وإلا null. */
  readonly contractUrl: string | null;
}

/** القالب العام يصوغه المستقبِل: لا يصله نص الصلاحية، فعلى قالبه أن يذكره (القرار 148). */
function buildSignInMailBody(
  mailUrl: string,
  recipient: string,
  { activateUrl, signInUrl, contractUrl }: MailLinks,
): string {
  if (!isResend(mailUrl)) {
    return JSON.stringify({
      template: "masar_online_sign_in",
      email: recipient,
      url: activateUrl,
    });
  }
  const html = [
    '<div dir="rtl" style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f4f6f9;color:#1c2226;border-radius:16px;">',
    `<h2 style="margin:0 0 12px;color:#1c2226;">${text.title}</h2>`,
    `<p style="margin:0 0 20px;line-height:1.7;color:#475569;">${fill(text.intro, { minutes: String(CLAIM_MINUTES) })}</p>`,
    `<p style="margin:0 0 20px;"><a href="${activateUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#a6e22e;color:#11181c;font-weight:bold;text-decoration:none;">${text.button}</a></p>`,
    `<p style="margin:0 0 20px;line-height:1.7;color:#475569;">${text.expired} <a href="${signInUrl}" style="color:#1c2226;">${text.request}</a></p>`,
    ...(contractUrl === null
      ? []
      : [
          `<p style="margin:0 0 20px;line-height:1.7;color:#475569;">${text.contract} <a href="${contractUrl}" style="color:#1c2226;">${text.contractLink}</a></p>`,
        ]),
    `<p style="margin:0;font-size:12px;color:#64748b;">${text.ignore}</p>`,
    "</div>",
  ].join("");
  return JSON.stringify({
    from: mailFrom(),
    to: [recipient],
    subject: text.subject,
    html,
  });
}

/**
 * رسالة الدخول الوحيدة إلى يلا ستارت: يرسلها نموذج الدخول وعامل التفعيل بالجسم نفسه، لأن المستقبِل
 * (`ONLINE_MAIL_URL`) لا يعرف غيره. `contractOrderId`: طلب وُقّع معه عقد، فيزيد رابط نسخته في رسالة التفعيل.
 */
export function sendSignInMail(
  mail: { readonly url: string; readonly token: string },
  recipient: string,
  claimToken: string,
  contractOrderId: string | null = null,
): Promise<MessageOutcome> {
  // الدخول كله على مضيف يلا ستارت (القرار 144)
  const origin = yallaOrigin();
  const links = {
    activateUrl: `${origin}/online/activate#${claimToken}`,
    signInUrl: `${origin}/online/sign-in`,
    contractUrl:
      contractOrderId === null
        ? null
        : `${origin}${YALLA_SIGNED_CONTRACT_PATH}?order=${contractOrderId}`,
  };
  return postMessage({
    url: mail.url,
    redirect: "error",
    headers: { Authorization: `Bearer ${mail.token}`, "Content-Type": "application/json" },
    body: buildSignInMailBody(mail.url, recipient, links),
    timeoutMs: MAIL_TIMEOUT_MS,
  });
}
