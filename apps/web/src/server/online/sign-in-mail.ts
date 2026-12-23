import "server-only";
import type { MessageOutcome } from "@masar/domain";
import { fill } from "@/i18n/fill";
import { signInMailAr as text } from "@/i18n/dictionaries/sign-in-mail-ar";
import { postMessage } from "../messaging/post-message";
import { yallaOrigin } from "../public-origin";
import { CLAIM_MINUTES } from "./claims";

const MAIL_TIMEOUT_MS = 8000;
const DEFAULT_MAIL_FROM = "يلا ستارت — مسار الأبطال <noreply@mastersway.co>";

/** القالب العام يصوغه المستقبِل: لا يصله نص الصلاحية، فعلى قالبه أن يذكره (القرار 148). */
function buildSignInMailBody(
  mailUrl: string,
  recipient: string,
  activateUrl: string,
  signInUrl: string,
): string {
  const isResend = new URL(mailUrl).hostname.toLowerCase() === "api.resend.com";
  if (!isResend) {
    return JSON.stringify({
      template: "masar_online_sign_in",
      email: recipient,
      url: activateUrl,
    });
  }
  const envFrom = process.env.ONLINE_MAIL_FROM?.trim();
  const from = envFrom && envFrom.length > 0 ? envFrom : DEFAULT_MAIL_FROM;
  const html = [
    '<div dir="rtl" style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f4f6f9;color:#1c2226;border-radius:16px;">',
    `<h2 style="margin:0 0 12px;color:#1c2226;">${text.title}</h2>`,
    `<p style="margin:0 0 20px;line-height:1.7;color:#475569;">${fill(text.intro, { minutes: String(CLAIM_MINUTES) })}</p>`,
    `<p style="margin:0 0 20px;"><a href="${activateUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#a6e22e;color:#11181c;font-weight:bold;text-decoration:none;">${text.button}</a></p>`,
    `<p style="margin:0 0 20px;line-height:1.7;color:#475569;">${text.expired} <a href="${signInUrl}" style="color:#1c2226;">${text.request}</a></p>`,
    `<p style="margin:0;font-size:12px;color:#64748b;">${text.ignore}</p>`,
    "</div>",
  ].join("");
  return JSON.stringify({
    from,
    to: [recipient],
    subject: text.subject,
    html,
  });
}

/**
 * رسالة الدخول الوحيدة إلى يلا ستارت: يرسلها نموذج الدخول وعامل التفعيل بالجسم نفسه، لأن المستقبِل
 * (`ONLINE_MAIL_URL`) لا يعرف غيره.
 */
export function sendSignInMail(
  mail: { readonly url: string; readonly token: string },
  recipient: string,
  claimToken: string,
): Promise<MessageOutcome> {
  // الدخول كله على مضيف يلا ستارت (القرار 144)
  const origin = yallaOrigin();
  const activateUrl = `${origin}/online/activate#${claimToken}`;
  const signInUrl = `${origin}/online/sign-in`;
  return postMessage({
    url: mail.url,
    redirect: "error",
    headers: { Authorization: `Bearer ${mail.token}`, "Content-Type": "application/json" },
    body: buildSignInMailBody(mail.url, recipient, activateUrl, signInUrl),
    timeoutMs: MAIL_TIMEOUT_MS,
  });
}
