"use server";

import { isDigitalEnrollmentActive } from "@masar/domain";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { EMAIL_LENGTH_MAX } from "@/features/online/model";
import { requestIp } from "../checkout/throttle";
import { logger } from "../logger";
import {
  claimSession,
  clearSession,
  enterProgram,
  purchaseCanEnter,
  readPurchase,
  switchEnrollment,
} from "./auth";
import { isOutdatedLink, issueClaim } from "./claims";
import { mailConfig, onlineEnabled, onlinePreview } from "./config";
import { sendSignInMail } from "./sign-in-mail";
import { allowSignInClaim, allowSignInLink } from "./throttle";

const REFUSED_SIGN_IN = {
  limited: "/online/sign-in?notice=link_limited",
  unavailable: "/online/sign-in?notice=service_off",
} as const;

interface MailConfig {
  readonly url: string;
  readonly token: string;
}

/**
 * يصدر الرابط ويرسله إن كان للبريد اشتراك سارٍ. يعمل بعد الرد، فلا يكشف زمن الرد وجود البريد؛ وفشله
 * يُسجَّل للمشغّل بلا بريد ولا رابط.
 */
async function mailSignInLink(mail: MailConfig, recipient: string): Promise<void> {
  try {
    const token = await issueClaim(recipient);
    if (token === null) return;
    const outcome = await sendSignInMail(mail, recipient, token);
    if (outcome.kind === "accepted") return;
    logger.error(
      "online.sign_in_mail_failed",
      "status" in outcome ? { status: outcome.status } : { reason: outcome.reason },
    );
  } catch (error) {
    logger.error("online.sign_in_mail_failed", { error });
  }
}

export async function sendSignIn(form: FormData): Promise<void> {
  if (!onlineEnabled() || onlinePreview()) notFound();
  const mail = mailConfig();
  const email = z.email().max(EMAIL_LENGTH_MAX).safeParse(form.get("email"));
  if (mail && email.success) {
    const recipient = email.data.toLowerCase();
    const decision = await allowSignInLink(await requestIp(), recipient);
    // الحد قبل البحث عن البريد وعلى كل بريد: إظهاره لا يكشف اشتراكًا، وإخفاؤه وعدٌ برسالة لن تصل
    if (decision !== "allowed") redirect(REFUSED_SIGN_IN[decision]);
    after(() => mailSignInLink(mail, recipient));
  }
  redirect("/online/sign-in?notice=sent");
}

export async function activate(form: FormData): Promise<void> {
  if (!onlineEnabled() || onlinePreview()) notFound();
  const token = form.get("proof");
  const decision = await allowSignInClaim(await requestIp());
  if (decision !== "allowed") redirect(REFUSED_SIGN_IN[decision]);
  if (typeof token !== "string" || !(await claimSession(token))) {
    const outdated = typeof token === "string" && (await isOutdatedLink(token));
    redirect(`/online/sign-in?notice=${outdated ? "link_renewed" : "expired"}`);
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
  redirect(await enterProgram(purchase.orderId));
}

/** من حساب فُتح بالبريد إلى اشتراك آخر بالبريد نفسه. */
export async function openOtherEnrollment(form: FormData): Promise<void> {
  if (!onlineEnabled()) notFound();
  const orderId = z.uuid().safeParse(form.get("order"));
  const opened = orderId.success && (await switchEnrollment(orderId.data));
  redirect(opened ? "/online/account" : "/online/account?notice=unavailable");
}

export async function signOut(): Promise<void> {
  if (!onlineEnabled()) notFound();
  await clearSession();
  redirect("/online");
}
