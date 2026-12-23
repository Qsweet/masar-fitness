"use server";

import { isDigitalEnrollmentActive } from "@masar/domain";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { EMAIL_LENGTH_MAX } from "@/features/online/model";
import { allowSubmitForMobile, allowSubmitFromIp, requestIp } from "../checkout/throttle";
import { getEnv } from "../env";
import {
  claimSession,
  clearSession,
  issueClaim,
  issueSessionForOrder,
  purchaseCanEnter,
  readPurchase,
} from "./auth";
import { mailConfig, onlineEnabled, onlinePreview } from "./config";
import { digestToken } from "./vault";

const MAIL_TIMEOUT_MS = 8000;
const DEFAULT_MAIL_FROM = "يلا ستارت — مسار الأبطال <noreply@mastersway.co>";

function buildSignInMailBody(mailUrl: string, recipient: string, activateUrl: string): string {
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
    '<h2 style="margin:0 0 12px;color:#1c2226;">رابط دخولك المباشر إلى يلا ستارت</h2>',
    '<p style="margin:0 0 20px;line-height:1.7;color:#475569;">اضغط على الزر أدناه لفتح حسابك وبرنامجك التدريبي مباشرة (الرابط صالح لمرة واحدة فقط):</p>',
    `<p style="margin:0 0 20px;"><a href="${activateUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#a6e22e;color:#11181c;font-weight:bold;text-decoration:none;">دخول حسابي الآن ←</a></p>`,
    '<p style="margin:0;font-size:12px;color:#64748b;">إذا لم تطلب هذا الرابط، يمكنك تجاهل الرسالة بأمان.</p>',
    "</div>",
  ].join("");
  return JSON.stringify({
    from,
    to: [recipient],
    subject: "رابط دخولك المباشر إلى يلا ستارت — Yalla Start",
    html,
  });
}

export async function sendSignIn(form: FormData): Promise<void> {
  if (!onlineEnabled() || onlinePreview()) notFound();
  const mail = mailConfig();
  const email = z.email().max(EMAIL_LENGTH_MAX).safeParse(form.get("email"));
  if (
    mail &&
    email.success &&
    allowSubmitFromIp(await requestIp()) &&
    allowSubmitForMobile(digestToken(email.data.toLowerCase()))
  ) {
    const recipient = email.data.toLowerCase();
    const token = await issueClaim(recipient);
    if (token !== null) {
      try {
        const activateUrl = `${getEnv().SITE_URL}/online/activate#${token}`;
        await fetch(mail.url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
          headers: { Authorization: `Bearer ${mail.token}`, "Content-Type": "application/json" },
          body: buildSignInMailBody(mail.url, recipient, activateUrl),
        });
      } catch {
        // لا يكشف الرد وجود بريد أو يطبع بيانات الدخول.
      }
    }
  }
  redirect("/online/sign-in?notice=sent");
}

export async function activate(form: FormData): Promise<void> {
  if (!onlineEnabled() || onlinePreview()) notFound();
  const token = form.get("proof");
  if (
    typeof token !== "string" ||
    !allowSubmitFromIp(await requestIp()) ||
    !(await claimSession(token))
  ) {
    redirect("/online/sign-in?notice=expired");
  }
  redirect("/online/today");
}

/**
 * دخول فوري بضغطة واحدة بعد الدفع المؤكّد عبر كوكي الشراء الموثّق دون إجبار العميل على فتح البريد الإلكتروني.
 * الكوكي مختوم من الخادم: رمز رابط الطلب وحده يرد حامله إلى الدخول بالبريد (EA-041).
 */
export async function enterAfterPayment(): Promise<void> {
  if (!onlineEnabled()) notFound();
  const purchase = await readPurchase();
  if (
    purchase === null ||
    !isDigitalEnrollmentActive({
      grantedAt: purchase.grantedAt,
      expiresAt: purchase.expiresAt,
      orderStatus: purchase.order.status,
      freeze: purchase.freeze,
    })
  ) {
    redirect("/online/status");
  }
  if (!(await purchaseCanEnter())) redirect("/online/sign-in");
  await issueSessionForOrder(purchase.orderId);
  redirect("/online/today");
}

export async function signOut(): Promise<void> {
  if (!onlineEnabled()) notFound();
  await clearSession();
  redirect("/online");
}
