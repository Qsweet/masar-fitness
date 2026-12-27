import "server-only";
import {
  claimTrialMail,
  finishTrialMail,
  hasGrantedEnrollment,
  listingPrices,
  sweepTrialMails,
  type MessageResult,
  type TrialMailClaim,
} from "@masar/db";
import {
  decideMessage,
  isTrialOpen,
  MESSAGE_INTERNAL_ERROR,
  money,
  type MessageOutcome,
} from "@masar/domain";
import { programSchema } from "@/features/online/model";
import { getDb } from "../../db";
import { logger } from "../../logger";
import { isResend, mailFrom } from "../../messaging/mail-provider";
import { outcomeStatus, postMessage } from "../../messaging/post-message";
import { mailConfig } from "../config";
import { onlineOffers } from "../offers";
import {
  trialEndingMail,
  trialWelcomeMail,
  type TrialMailContent,
  type TrialPromotion,
} from "./mail-text";
import { trialTermsForMail } from "./terms";

const MAIL_TIMEOUT_MS = 8_000;
/** أقصى رسائل لكل دورة: مع مهلاتها أقل من مهلة الوحدة. */
const TRIAL_MAIL_BATCH = 20;

type MailConfig = NonNullable<ReturnType<typeof mailConfig>>;

/** `key`: لرسائل الطابور وحدها، فلا تتكرر رسالة أُعيد إرسالها عند من يفهمه. */
export function postTrialMail(
  mail: MailConfig,
  email: string,
  content: TrialMailContent,
  { template, key }: { readonly template: string; readonly key?: string },
): Promise<MessageOutcome> {
  const body = isResend(mail.url)
    ? { from: mailFrom(), to: [email], ...content }
    : { template, email, ...content };
  return postMessage({
    url: mail.url,
    redirect: "error",
    headers: {
      Authorization: `Bearer ${mail.token}`,
      "Content-Type": "application/json",
      ...(key === undefined ? {} : { "Idempotency-Key": key }),
    },
    body: JSON.stringify(body),
    timeoutMs: MAIL_TIMEOUT_MS,
  });
}

/** عرض تلقائي أنشأه النادي وسارٍ الآن على هذا البرنامج، بالحساب الذي تعرضه صفحة الباقات. بلا عرض: null. */
async function currentPromotion(productId: string): Promise<TrialPromotion | null> {
  const offer = (await onlineOffers(new Date())).find(
    ({ version }) => version.product.id === productId,
  );
  if (offer === undefined) return null;
  const { product, priceMinor, currency } = offer.version;
  const listed = {
    productId,
    kind: "digital_program" as const,
    listPrice: money(priceMinor, currency),
    paidMonths: null,
    paidDays: null,
  };
  const price = (await listingPrices(getDb(), product.clubId, [listed], new Date())).get(productId);
  const was = price?.discount?.listPrice.amountMinor ?? 0;
  return price !== undefined && was > price.price.amountMinor
    ? { program: product.nameAr, priceMinor: price.price.amountMinor, wasMinor: was }
    : null;
}

function loadTrial(id: string) {
  return getDb().digitalTrial.findUniqueOrThrow({
    where: { id },
    include: { offer: { select: { content: true, version: { select: { productId: true } } } } },
  });
}
type MailTrial = Awaited<ReturnType<typeof loadTrial>>;

/** سبب ألا تُرسل: يُفحص لحظة الإرسال لا وقت الإدراج. */
async function skipReason(trial: MailTrial): Promise<string | null> {
  if ((await trialTermsForMail()) === null) return "trial_off";
  if (trial.erasedAt !== null) return "erased";
  if (!isTrialOpen(trial, new Date())) return "ended";
  const converted = trial.mergedAt !== null || (await hasGrantedEnrollment(getDb(), trial.email));
  return converted ? "converted" : null;
}

async function content(trial: MailTrial, kind: TrialMailClaim["kind"]): Promise<TrialMailContent> {
  if (kind === "welcome") {
    const { sessions } = programSchema.parse(trial.offer.content);
    return trialWelcomeMail(trial.expiresAt, Math.min(sessions.length, trial.days));
  }
  return trialEndingMail(
    trial.expiresAt,
    trial.offersConsentedAt === null
      ? null
      : { promotion: await currentPromotion(trial.offer.version.productId) },
  );
}

type Attempt = MessageOutcome | { readonly kind: "skipped"; readonly reason: string };

async function attempt(mail: MailConfig, { trialId, kind }: TrialMailClaim): Promise<Attempt> {
  try {
    const trial = await loadTrial(trialId);
    const reason = await skipReason(trial);
    if (reason !== null) return { kind: "skipped", reason };
    return await postTrialMail(mail, trial.email, await content(trial, kind), {
      template: `masar_online_trial_${kind}`,
      key: `digital_trial:${trialId}:${kind}`,
    });
  } catch (error) {
    // `postMessage` لا يرمي: العطل وقع قبل الإرسال (القاعدة أو الإعداد)
    logger.error("online.trial_mail_prepare_failed", { trialId, mail: kind, error });
    return { kind: "not_sent", reason: MESSAGE_INTERNAL_ERROR };
  }
}

type DeliveryResult = MessageResult["decision"]["kind"] | "expired";

async function deliver(mail: MailConfig, claim: TrialMailClaim): Promise<DeliveryResult> {
  const outcome = await attempt(mail, claim);
  const now = new Date();
  const result: MessageResult =
    outcome.kind === "skipped"
      ? { decision: outcome, status: null }
      : { decision: decideMessage(outcome, claim.attempts, now), status: outcomeStatus(outcome) };
  const { decision } = result;
  if (decision.kind === "retry" || decision.kind === "review") {
    const { trialId, kind: mailKind, attempts } = claim;
    const { kind: next, reason } = decision;
    logger.error("online.trial_mail_failed", { trialId, mail: mailKind, attempts, next, reason });
  }
  // false: انقضت مهلة الحجز أثناء الإرسال ونقل الكنس الصف إلى المراجعة
  return (await finishTrialMail(getDb(), claim, result, now)) ? decision.kind : "expired";
}

export interface TrialDispatchSummary {
  /** false: لا بريد مضبوط، فلم تُحجز رسالة. */
  readonly configured: boolean;
  readonly sent: number;
  readonly retry: number;
  readonly review: number;
  readonly skipped: number;
  readonly expired: number;
}

/** دورة واحدة بمؤقت البريد نفسه: كنس، ثم رسالة في كل مرة. رسالتان على الأكثر لكل تجربة. */
export async function runTrialDispatch(): Promise<TrialDispatchSummary> {
  const mail = mailConfig();
  const review = await sweepTrialMails(getDb(), new Date());
  const counts = { sent: 0, retry: 0, review, skipped: 0, expired: 0 };
  for (let index = 0; mail !== null && index < TRIAL_MAIL_BATCH; index += 1) {
    const claim = await claimTrialMail(getDb(), new Date());
    if (claim === null) break;
    counts[await deliver(mail, claim)] += 1;
  }
  return { configured: mail !== null, ...counts };
}
