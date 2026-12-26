/**
 * طابور رسائل إلغاء مواعيد الخدمات (القرار 182): صف لكل حجز ألغاه النادي، يُدرج في معاملة الإلغاء نفسها.
 * الحجز والإعادة والكنس بقواعد طابور الإيصالات (`receipt-queue.ts`): ما قد يكون وصل لا يُعاد آليًا.
 */
import { randomUUID } from "node:crypto";
import { MESSAGE_INTERRUPTED, MESSAGE_TOO_OLD } from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";
import { messageSweepTimes, type MessageResult } from "./receipt-queue";

/** طلب بلا بريد: يُسجَّل من البداية فيراه الموظف ويتصل. */
export const NO_EMAIL_REASON = "no_email";

export interface CancellationEmails {
  readonly clubId: string;
  readonly bookingIds: readonly string[];
  /** حقوق مدّ هذا الإلغاء صلاحيتها: التاريخ الجديد يُذكر لأصحابها وحدهم. */
  readonly extendedEntitlementIds: readonly string[];
  readonly now: Date;
}

export async function enqueueCancellationEmails(tx: Tx, input: CancellationEmails): Promise<void> {
  const { clubId, bookingIds, extendedEntitlementIds, now } = input;
  if (bookingIds.length === 0) {
    return;
  }
  await tx.$executeRaw`
    INSERT INTO service_cancellation_emails (booking_id, club_id, state, last_reason,
      extended_until, next_attempt_at, created_at, updated_at)
    SELECT b.id, b.club_id,
      CASE WHEN o.customer_email IS NULL THEN 'skipped' ELSE 'pending' END,
      CASE WHEN o.customer_email IS NULL THEN ${NO_EMAIL_REASON} END,
      CASE WHEN e.id = ANY(${[...extendedEntitlementIds]}::uuid[]) THEN e.valid_until END,
      ${now}, ${now}, ${now}
    FROM service_bookings b
      JOIN service_entitlements e ON e.id = b.entitlement_id
      JOIN orders o ON o.id = e.order_id
    WHERE b.id = ANY(${[...bookingIds]}::uuid[]) AND b.club_id = ${clubId}::uuid
    ON CONFLICT (booking_id) DO NOTHING`;
}

export interface CancellationClaim {
  readonly bookingId: string;
  /** يشمل هذه المحاولة. */
  readonly attempts: number;
  readonly claimToken: string;
}

/** يحجز رسالة واحدة حان وقتها، الأقدم أولًا. الاختيار في CTE مُجسَّد كما في `claimOrderReceipt` (ENG-093). */
export async function claimCancellationEmail(db: Db, now: Date): Promise<CancellationClaim | null> {
  const token = randomUUID();
  const rows = await db.$queryRaw<{ booking_id: string; attempts: number }[]>`
    WITH due AS MATERIALIZED (
      SELECT booking_id FROM service_cancellation_emails
      WHERE state = 'pending' AND next_attempt_at <= ${now}
      ORDER BY next_attempt_at, booking_id LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE service_cancellation_emails q SET state = 'sending', attempts = q.attempts + 1,
      attempted_at = ${now}, claim_token = ${token}::uuid, updated_at = ${now}
    FROM due WHERE q.booking_id = due.booking_id
    RETURNING q.booking_id::text, q.attempts`;
  const row = rows[0];
  return row === undefined
    ? null
    : { bookingId: row.booking_id, attempts: row.attempts, claimToken: token };
}

const STATE_BY_DECISION = {
  sent: "sent",
  retry: "pending",
  review: "review",
  skipped: "skipped",
} as const;

/** يكتب النتيجة برمز الحجز نفسه. false: الحجز انقضى ونُقل الصف إلى المراجعة. */
export async function finishCancellationEmail(
  db: Db,
  claim: CancellationClaim,
  { decision, status }: MessageResult,
  now: Date,
): Promise<boolean> {
  const updated = await db.$executeRaw`
    UPDATE service_cancellation_emails SET state = ${STATE_BY_DECISION[decision.kind]},
      claim_token = NULL, next_attempt_at = ${decision.kind === "retry" ? decision.at : now},
      sent_at = ${decision.kind === "sent" ? now : null}, last_status = ${status},
      last_reason = ${decision.kind === "sent" ? null : decision.reason}, updated_at = ${now}
    WHERE booking_id = ${claim.bookingId}::uuid AND state = 'sending'
      AND claim_token = ${claim.claimToken}::uuid`;
  return updated === 1;
}

/** الحجز المنقضي وما مضى عليه أقصى العمر إلى المراجعة: ضبط البريد لاحقًا لا يرسل خبرًا قديمًا. */
export async function sweepCancellationEmails(db: Db, now: Date): Promise<number> {
  const { stuck, stale } = messageSweepTimes(now);
  const interrupted = await db.$executeRaw`
    UPDATE service_cancellation_emails SET state = 'review', claim_token = NULL,
      last_reason = ${MESSAGE_INTERRUPTED}, updated_at = ${now}
    WHERE state = 'sending' AND attempted_at < ${stuck}`;
  const old = await db.$executeRaw`
    UPDATE service_cancellation_emails SET state = 'review', last_reason = ${MESSAGE_TOO_OLD},
      updated_at = ${now}
    WHERE state = 'pending' AND created_at < ${stale}`;
  return interrupted + old;
}

export interface CancellationEmail {
  readonly email: string;
  readonly locale: string;
  readonly customerName: string;
  readonly reference: string;
  readonly publicToken: string;
  readonly packageName: { readonly ar: string; readonly en: string };
  /** خدمة خاصة (التأهيل): لا يُذكر اسمها في الرسالة. */
  readonly private: boolean;
  readonly startsAt: Date;
  readonly extendedUntil: Date | null;
}

/** ما تقوله الرسالة. null: أُغلقت الباقة بعد الإلغاء (استُرد مالها)، فلا جلسة عادت ولا موعد يُختار. */
export async function loadCancellationEmail(
  db: Db,
  bookingId: string,
): Promise<CancellationEmail | null> {
  const row = await db.serviceCancellationEmail.findUniqueOrThrow({
    where: { bookingId },
    select: {
      extendedUntil: true,
      booking: {
        select: {
          slot: { select: { startsAt: true } },
          entitlement: {
            select: {
              status: true,
              private: true,
              orderItem: { select: { nameAr: true, nameEn: true } },
              order: {
                select: {
                  customerEmail: true,
                  locale: true,
                  customerName: true,
                  reference: true,
                  publicToken: true,
                },
              },
            },
          },
        },
      },
    },
  });
  const { slot, entitlement } = row.booking;
  const { customerEmail, ...order } = entitlement.order;
  if (entitlement.status !== "active" || customerEmail === null) {
    return null;
  }
  return {
    ...order,
    email: customerEmail,
    packageName: { ar: entitlement.orderItem.nameAr, en: entitlement.orderItem.nameEn },
    private: entitlement.private,
    startsAt: slot.startsAt,
    extendedUntil: row.extendedUntil,
  };
}
