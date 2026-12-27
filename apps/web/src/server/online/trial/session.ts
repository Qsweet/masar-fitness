import "server-only";
import { isTrialOpen } from "@masar/domain";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { getDb } from "../../db";
import { onYallaHost } from "../../public-origin";
import type { ProofTx } from "../email-proof";
import { cookieOptions, SESSION_MS, SESSION_SECONDS, trialCookieName } from "../online-cookies";
import { VALID_TOKEN } from "../session-store";
import { digestToken, randomToken } from "../vault";
import { trialTerms, type TrialTerms } from "./terms";

/**
 * جلسة التجربة (القرار 184): كوكي مستقلة يفتحها رابط البريد وحده، فكل جلسة هنا دليل على البريد. لا تفتح شاشة
 * من شاشات المشترك، ولا تفتحها جلسة المشترك. تعيش بعد نهاية التجربة ليرى صاحبها صفحة النهاية ويحذف بياناته.
 */
const TRIAL_SESSION_SCOPE = "trial-session:";
const TRIAL_INCLUDE = { offer: { select: { content: true } }, activity: true } as const;

function trialSessionDigest(token: string): string {
  return digestToken(`${TRIAL_SESSION_SCOPE}${token}`);
}

async function sessionToken(): Promise<string | null> {
  const token = (await cookies()).get(trialCookieName())?.value;
  return token !== undefined && VALID_TOKEN.test(token) ? token : null;
}

/** يكتب صف الجلسة، ويرد رمزها لكوكي تُكتب بعد اعتماد المعاملة. */
export async function createTrialSession(tx: ProofTx, trialId: string, now: Date): Promise<string> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_MS);
  await tx.digitalTrialSession.create({
    data: { digest: trialSessionDigest(token), trialId, expiresAt },
  });
  return token;
}

export async function writeTrialCookie(token: string): Promise<void> {
  (await cookies()).set(trialCookieName(), token, cookieOptions(SESSION_SECONDS));
}

export async function clearTrialSession(): Promise<void> {
  const token = await sessionToken();
  if (token !== null) {
    await getDb().digitalTrialSession.deleteMany({ where: { digest: trialSessionDigest(token) } });
  }
  (await cookies()).delete(trialCookieName());
}

/** تجربة هذا المتصفح، منتهية أو قائمة، أو null. لا تنظر إلى الإعداد: ذلك لـ`requireTrial`. */
export const currentTrial = cache(async () => {
  if (!(await onYallaHost())) return null;
  const token = await sessionToken();
  if (token === null) return null;
  const session = await getDb().digitalTrialSession.findFirst({
    where: {
      digest: trialSessionDigest(token),
      expiresAt: { gt: new Date() },
      trial: { mergedAt: null },
    },
    select: { trial: { include: TRIAL_INCLUDE } },
  });
  return session?.trial ?? null;
});

export type TrialRow = NonNullable<Awaited<ReturnType<typeof currentTrial>>>;

export interface TrialAccess {
  readonly trial: TrialRow;
  readonly terms: TrialTerms;
}

/** حارس كل إجراء على تجربة: الإعداد مفعّل ومنشور، وجلسة في هذا المتصفح. */
export async function requireTrial(): Promise<TrialAccess> {
  const terms = (await trialTerms()) ?? notFound();
  return { terms, trial: (await currentTrial()) ?? redirect(YALLA_TRIAL_PATH) };
}

/** وحارس كل ما تفتحه التجربة: لم تنتهِ مدتها. */
export async function requireOpenTrial(): Promise<TrialAccess> {
  const access = await requireTrial();
  return isTrialOpen(access.trial, new Date()) ? access : redirect(YALLA_TRIAL_PATH);
}
