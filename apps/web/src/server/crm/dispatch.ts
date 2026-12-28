/**
 * مرسِل أحداث نظام علاقات العملاء (القرار 168، docs/CRM_LINK.md): الجسم موقّع بـHMAC-SHA256 مع الوقت، ومعرّف
 * الحدث ثابت في كل إعادة فلا يُسجَّل مرتين عند المستقبِل.
 */
import { createHmac } from "node:crypto";
import {
  dueCrmEvents,
  enqueueCrmEvents,
  readCrmPayload,
  recordCrmDelivery,
  type CrmDelivery,
  type CrmQueueRow,
  type Db,
} from "@masar/db";

const MIN_SECRET_LENGTH = 32;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const TIMEOUT_MS = 15_000;
const BATCH = 30;
/** الانتظار يتضاعف بعد كل فشل (1، 2، 4… دقيقة) حتى ساعة، ويتوقف بعد سبعة أيام. */
const MAX_RETRY_MINUTES = 60;
const GIVE_UP_MS = 604_800_000;
/** رفض لمحتوى الحدث نفسه: الإعادة لن تغيّره. غيره (401 لسر خاطئ مثلًا) يُصلحه المالك فيُعاد. */
const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_LARGE = 413;

export interface CrmTarget {
  readonly url: string;
  readonly secret: string;
  /**
   * `CRM_SERVICE_EVENTS=yes` (القرار 173): يرسل طلبات الخدمات. مغلق افتراضيًا حتى يعرف النظام الآخر حالة
   * «خدمة»، وإلا وضعها في المراجعة حيث تُكتب اشتراكًا.
   */
  readonly includeServices?: boolean;
}

const EXPLICIT_YES = "yes";

/** null: الربط مطفأ. إعداد ناقص أو ضعيف يُرمى باسم المتغير وحده. */
export function crmTarget(env: Readonly<Record<string, string | undefined>>): CrmTarget | null {
  const { CRM_WEBHOOK_URL: rawUrl = "", CRM_WEBHOOK_SECRET: rawSecret = "" } = env;
  const url = rawUrl.trim();
  const secret = rawSecret.trim();
  if (url === "" && secret === "") {
    return null;
  }
  if (!URL.canParse(url) || new URL(url).protocol !== "https:") {
    throw new Error("CRM_WEBHOOK_URL must be an https address.");
  }
  // المحارف المطبوعة وحدها: سر نُسخ مخفيًا بالنقاط يُكشف هنا لا بعد رفض كل حدث
  if (secret.length < MIN_SECRET_LENGTH || !/^[\x21-\x7e]+$/u.test(secret)) {
    throw new Error("CRM_WEBHOOK_SECRET must be at least 32 plain characters.");
  }
  return { url, secret, includeServices: env.CRM_SERVICE_EVENTS?.trim() === EXPLICIT_YES };
}

export function signCrmBody(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

type Outcome =
  | { readonly ok: true; readonly status: number }
  | { readonly ok: false; readonly status: number | null; readonly reason: string };

async function post(target: CrmTarget, body: string, fetchImpl: typeof fetch, now: Date) {
  const timestamp = String(Math.floor(now.getTime() / MS_PER_SECOND));
  try {
    const response = await fetchImpl(target.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Masar-Timestamp": timestamp,
        "X-Masar-Signature": signCrmBody(target.secret, timestamp, body),
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel();
    const { ok, status } = response;
    return (ok ? { ok, status } : { ok, status, reason: `http_${String(status)}` }) as Outcome;
  } catch {
    return { ok: false, status: null, reason: "network" } satisfies Outcome;
  }
}

export function decideCrmDelivery(outcome: Outcome, row: CrmQueueRow, now: Date): CrmDelivery {
  if (outcome.ok) {
    return { kind: "sent", status: outcome.status };
  }
  const { status, reason } = outcome;
  const old = now.getTime() - row.createdAt.getTime() >= GIVE_UP_MS;
  if (old || status === HTTP_BAD_REQUEST || status === HTTP_TOO_LARGE) {
    return { kind: "review", status, reason };
  }
  const minutes = Math.min(2 ** row.attempts, MAX_RETRY_MINUTES);
  return { kind: "retry", status, reason, at: new Date(now.getTime() + minutes * MS_PER_MINUTE) };
}

export interface CrmDispatchSummary {
  readonly queued: number;
  readonly sent: number;
  readonly retry: number;
  readonly review: number;
  readonly skipped: number;
}

export async function runCrmDispatch(input: {
  readonly db: Db;
  readonly target: CrmTarget;
  readonly fetchImpl?: typeof fetch;
  readonly clock?: () => Date;
}): Promise<CrmDispatchSummary> {
  const { db, target, fetchImpl = fetch, clock = () => new Date() } = input;
  const queued = await enqueueCrmEvents(db, clock(), {
    includeServices: target.includeServices === true,
  });
  const counts = { sent: 0, retry: 0, review: 0, skipped: 0 };
  for (const row of await dueCrmEvents(db, clock(), BATCH)) {
    const data = await readCrmPayload(db, row, clock());
    const now = clock();
    const result: CrmDelivery =
      data === null
        ? { kind: "skipped", status: null, reason: "entity_gone" }
        : decideCrmDelivery(
            await post(
              target,
              JSON.stringify({ id: row.id, event: row.event, data }),
              fetchImpl,
              now,
            ),
            row,
            now,
          );
    await recordCrmDelivery(db, row, result, clock());
    counts[result.kind] += 1;
    // الطرف الآخر لا يستجيب: لا معنى لانتظار المهلة مع كل حدث، والدورة التالية بعد دقيقة
    if (result.kind === "retry" && result.status === null) {
      break;
    }
  }
  return { queued, ...counts };
}
