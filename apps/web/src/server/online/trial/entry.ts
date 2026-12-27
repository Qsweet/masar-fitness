import "server-only";
import { ensureTransaction, hasGrantedEnrollment, startDigitalTrial } from "@masar/db";
import { getDb } from "../../db";
import { onYallaHost } from "../../public-origin";
import { CLAIM_MINUTES } from "../claims";
import { VALID_TOKEN } from "../session-store";
import { digestToken, randomToken } from "../vault";
import { createTrialSession, writeTrialCookie } from "./session";
import { trialProgram } from "./settings";
import type { TrialTerms } from "./terms";

const TRIAL_LINK_SCOPE = "trial-link:";
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

function linkDigest(token: string): string {
  return digestToken(`${TRIAL_LINK_SCOPE}${token}`);
}

/**
 * رابط لمرة واحدة إلى البريد، بالمدة نفسها لرابط الدخول. يُصدر لكل بريد بلا تفريق: ما يخص صاحبه (تجربة سابقة أو
 * اشتراك) يُقال بعد فتحه، فلا يعرفه من كتب بريد غيره. ومعه تُحذف الروابط التي انتهت منذ يوم.
 */
export async function issueTrialLink(email: string, offersConsent: boolean): Promise<string> {
  const now = new Date();
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + CLAIM_MINUTES * MINUTE_MS);
  const db = getDb();
  await db.$transaction([
    db.digitalTrialLink.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } },
    }),
    db.digitalTrialLink.updateMany({
      where: { email, consumedAt: null, expiresAt: { gt: now } },
      data: { expiresAt: now },
    }),
    db.digitalTrialLink.create({
      data: { digest: linkDigest(token), email, offersConsent, expiresAt },
    }),
  ]);
  return token;
}

/** `member`: للبريد اشتراك حالي أو سابق، فلا تجربة له. `invalid`: رابط لا يعمل. */
export type TrialOpening = "opened" | "member" | "invalid" | "unavailable";

/**
 * يفتح الرابط فيثبت البريد، ثم يبدأ التجربة أو يعود إلى القائمة بمدتها نفسها. القيد الفريد على البريد هو الحكم:
 * رابطان مختلفان في اللحظة نفسها يصلان إلى تجربة واحدة.
 */
export async function openTrialLink(token: string, { days }: TrialTerms): Promise<TrialOpening> {
  if (!VALID_TOKEN.test(token) || !(await onYallaHost())) return "invalid";
  const program = await trialProgram();
  // قبل استهلاك الرابط: برنامج أُوقف بيعه لحظتها لا يضيّع رابط صاحبه
  if (program === null) return "unavailable";
  const now = new Date();
  const digest = linkDigest(token);
  const opened = await ensureTransaction(getDb(), async (tx) => {
    const { count } = await tx.digitalTrialLink.updateMany({
      where: { digest, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (count !== 1) return "invalid" as const;
    const { email, offersConsent } = await tx.digitalTrialLink.findUniqueOrThrow({
      where: { digest },
    });
    if (await hasGrantedEnrollment(tx, email)) return "member" as const;
    const start = { email, versionId: program.versionId, days, offersConsent, now };
    const { id } = await startDigitalTrial(tx, start);
    return { session: await createTrialSession(tx, id, now) };
  });
  if (typeof opened === "string") return opened;
  await writeTrialCookie(opened.session);
  return "opened";
}
