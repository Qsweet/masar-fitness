import "server-only";
import {
  claimDigitalDelivery,
  finishDigitalDelivery,
  sweepDigitalDeliveries,
  type DigitalDeliveryClaim,
  type DigitalDeliveryTarget,
  type MessageResult,
} from "@masar/db";
import { decideMessage, MESSAGE_INTERNAL_ERROR, type MessageOutcome } from "@masar/domain";
import { getDb } from "../db";
import { logger } from "../logger";
import { outcomeStatus, postMessage } from "../messaging/post-message";
import { issueActivationClaim } from "./claims";
import { mailConfig, onlineEnabled, onlinePreview } from "./config";
import { sendSignInMail } from "./sign-in-mail";

/** أقصى صفوف لكل دورة: 20 × مهلة 10 ثوانٍ أقل من مهلة الوحدة. */
const DELIVERY_BATCH = 20;
const CONNECTOR_TIMEOUT_MS = 10_000;

/** يرسل صفًا واحدًا. null: لم يعد الاشتراك ساريًا (استُرد أو انتهى)، فلا رسالة. */
type Sender = (claim: DigitalDeliveryClaim) => Promise<MessageOutcome | null>;

function deliveryRef(claim: DigitalDeliveryClaim): string {
  return `digital_delivery:${claim.orderId}:${claim.target}`;
}

/**
 * هل لهذا الطلب عقد موقّع؟ استعلام هنا لا من `signed-contracts`: ذاك يقرأ الجلسة بوحدات Next، والعامل يعمل خارج
 * Next فيتوقف عند تحميلها.
 */
async function hasSignedContract(orderId: string): Promise<boolean> {
  return (await getDb().orderContract.count({ where: { orderId } })) > 0;
}

/** رسالة الدخول نفسها التي يطلبها العميل من صفحة الدخول: المستقبِل واحد وعقده واحد (EA-017). */
function activationSender(): Sender | null {
  const mail = mailConfig();
  if (mail === null || !onlineEnabled() || onlinePreview()) {
    return null;
  }
  return async ({ orderId }) => {
    const issued = await issueActivationClaim(orderId);
    if (issued === null) {
      return null;
    }
    const contractOrderId = (await hasSignedContract(orderId)) ? orderId : null;
    return sendSignInMail(mail, issued.email, issued.token, contractOrderId);
  };
}

function connectorSender(url: string | undefined, token: string | undefined): Sender | null {
  const [cleanUrl, cleanToken] = [url?.trim() ?? "", token?.trim() ?? ""];
  if (cleanUrl === "" || cleanToken === "") {
    return null;
  }
  return (claim) =>
    postMessage({
      url: cleanUrl,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cleanToken}`,
        "Idempotency-Key": deliveryRef(claim),
      },
      body: JSON.stringify({ orderId: claim.orderId, target: claim.target }),
      timeoutMs: CONNECTOR_TIMEOUT_MS,
    });
}

/** الأهداف المضبوطة وحدها: صفوف غيرها تبقى `pending` ولا تُحجز. */
function configuredSenders(): Map<DigitalDeliveryTarget, Sender> {
  const env = process.env;
  const all: readonly (readonly [DigitalDeliveryTarget, Sender | null])[] = [
    ["activation", activationSender()],
    ["nadaro", connectorSender(env.NADARO_WEBHOOK_URL, env.NADARO_WEBHOOK_TOKEN)],
    ["daftra", connectorSender(env.DAFTRA_WEBHOOK_URL, env.DAFTRA_WEBHOOK_TOKEN)],
  ];
  return new Map(all.flatMap(([target, sender]) => (sender === null ? [] : [[target, sender]])));
}

async function attempt(
  sender: Sender,
  claim: DigitalDeliveryClaim,
): Promise<MessageOutcome | null> {
  try {
    return await sender(claim);
  } catch (error) {
    // `postMessage` لا يرمي: العطل وقع قبل الإرسال (القاعدة أو الإعداد)
    logger.error("online.delivery_prepare_failed", { orderId: claim.orderId, error });
    return { kind: "not_sent", reason: MESSAGE_INTERNAL_ERROR };
  }
}

async function deliver(
  sender: Sender,
  claim: DigitalDeliveryClaim,
): Promise<MessageResult["decision"]["kind"] | "expired"> {
  const outcome = await attempt(sender, claim);
  const now = new Date();
  const result: MessageResult =
    outcome === null
      ? { decision: { kind: "skipped", reason: "enrollment_inactive" }, status: null }
      : {
          decision: decideMessage(outcome, claim.attempts, now),
          status: outcomeStatus(outcome),
        };
  const { decision } = result;
  if (decision.kind === "retry" || decision.kind === "review") {
    const event =
      decision.kind === "retry" ? "online.delivery_retry" : "online.delivery_needs_review";
    const { orderId, target, attempts } = claim;
    logger.error(event, { orderId, target, attempts, reason: decision.reason });
  }
  if (await finishDigitalDelivery(getDb(), claim, result, deliveryRef(claim), now)) {
    return decision.kind;
  }
  // انقضت مهلة الحجز أثناء الإرسال ونقل الكنس الصف إلى المراجعة: النتيجة لم تُكتب
  const { orderId, target } = claim;
  logger.error("online.delivery_claim_expired", { orderId, target, result: decision.kind });
  return "expired";
}

export interface DigitalDispatchSummary {
  /** الأهداف المضبوطة في هذه البيئة. */
  readonly targets: readonly DigitalDeliveryTarget[];
  readonly sent: number;
  readonly retry: number;
  /** ما انتقل إلى المراجعة في هذه الدورة، ومنه ما نقله الكنس. */
  readonly review: number;
  readonly skipped: number;
  /** محاولات انقضى حجزها قبل تسجيل نتيجتها: صفوفها في المراجعة. */
  readonly expired: number;
}

/** دورة المؤقت: كنس، ثم صف واحد في كل مرة، فتوقف العملية يترك رسالة غامضة واحدة على الأكثر. */
export async function runDigitalDispatch(): Promise<DigitalDispatchSummary> {
  const senders = configuredSenders();
  const targets = [...senders.keys()];
  const review = await sweepDigitalDeliveries(getDb(), new Date());
  const counts = { sent: 0, retry: 0, review, skipped: 0, expired: 0 };
  for (let index = 0; targets.length > 0 && index < DELIVERY_BATCH; index += 1) {
    const claim = await claimDigitalDelivery(getDb(), targets, new Date());
    const sender = claim === null ? undefined : senders.get(claim.target);
    if (claim === null || sender === undefined) {
      break;
    }
    counts[await deliver(sender, claim)] += 1;
  }
  return { targets, ...counts };
}
