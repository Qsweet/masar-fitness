import "server-only";
import { activeDigitalEnrollmentWhere, ensureTransaction } from "@masar/db";
import { getDb } from "../../db";
import { proveEmail } from "../email-entry";
import {
  endPurchaseSessions,
  lockEnrollmentAccess,
  openedByEmail,
  type ProofTx,
} from "../email-proof";
import { sessionData, sessionDigest, writeSessionCookie } from "../session-store";
import { randomToken } from "../vault";
import { importTrial } from "./merge";
import { currentTrial } from "./session";

/** اشتراك وحيد للبريد وسارٍ ولم يُفتح بالبريد بعد. ما عداه يمر برابط الدخول الذي يحكم في الجمع (القرار 180). */
async function provenByTrial(tx: ProofTx, orderId: string, email: string, now: Date) {
  const granted = await tx.digitalEnrollment.count({ where: { email, grantedAt: { not: null } } });
  if (granted !== 1 || (await openedByEmail(tx, orderId))) return false;
  const where = { orderId, email, ...activeDigitalEnrollmentWhere(now) };
  return (await tx.digitalEnrollment.count({ where })) === 1;
}

/**
 * من اشترى من متصفح فيه تجربته بالبريد نفسه: جلسة التجربة فتحها رابط وصل إلى بريده، فهي إثبات له. يُفتح اشتراكه
 * بالبريد وتنتقل بياناته بلا رابط ثانٍ. false: لا تجربة هنا للبريد نفسه، والدخول بكوكي الشراء كالمعتاد.
 */
export async function enterWithTrial(orderId: string): Promise<boolean> {
  const trial = await currentTrial();
  if (trial === null) return false;
  const now = new Date();
  const session = randomToken();
  const proven = await ensureTransaction(getDb(), async (tx) => {
    await lockEnrollmentAccess(tx, orderId);
    if (!(await provenByTrial(tx, orderId, trial.email, now))) return false;
    await endPurchaseSessions(tx, orderId);
    await proveEmail(tx, orderId, now);
    await tx.digitalAuthProof.create({ data: sessionData(orderId, sessionDigest(session), now) });
    return true;
  });
  if (!proven) return false;
  await writeSessionCookie(session);
  await importTrial(orderId);
  return true;
}
