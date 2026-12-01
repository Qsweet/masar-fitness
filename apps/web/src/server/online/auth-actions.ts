"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { EMAIL_LENGTH_MAX } from "@/features/online/model";
import { allowSubmitForMobile, allowSubmitFromIp, requestIp } from "../checkout/throttle";
import { getEnv } from "../env";
import { claimSession, clearSession, issueClaim } from "./auth";
import { mailConfig, onlineEnabled, onlinePreview } from "./config";
import { digestToken } from "./vault";

const MAIL_TIMEOUT_MS = 8000;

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
    const token = await issueClaim(email.data.toLowerCase());
    if (token !== null) {
      try {
        await fetch(mail.url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
          headers: { Authorization: `Bearer ${mail.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            template: "masar_online_sign_in",
            email: email.data.toLowerCase(),
            url: `${getEnv().SITE_URL}/online/activate#${token}`,
          }),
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

export async function signOut(): Promise<void> {
  if (!onlineEnabled()) notFound();
  await clearSession();
  redirect("/online");
}
