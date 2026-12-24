/**
 * كتابة تفعيل التجديدات العالقة من قبل القرار 143: مدة كاملة من يوم التشغيل. (التجديد الجديد يُفعَّل عند
 * تسوية دفعه في membership-write.ts.) حق العميل لا ينتظرها: القراءة تشتق
 * الحالة بـ`membershipStanding` نفسها. الكتابة تثبّت التاريخين (ولا يتغيران بعدها، trigger
 * `memberships_guard`) وتُبقي التقارير متسقة.
 *
 * كل عميل في معاملته تحت قفل صفه، وهو القفل الذي تأخذه تسوية الدفع، فلا يُفعَّل تجديد وطلب آخر
 * للعميل يُسوّى. المقفول يُتخطى (SKIP LOCKED) وتأخذه الدورة التالية.
 */
import {
  DomainError,
  formatPlainDate,
  membershipStandings,
  nextMembershipStatus,
  plainDateInZone,
  type MembershipRecord,
  type MembershipStanding,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit } from "./audit";
import { lockCustomer } from "./locks";
import { MEMBERSHIP_RECORD_SELECT, toMembershipRecords } from "./membership-read";
import { ensureTransaction, type Tx } from "./transaction";

/** عدد العملاء في الصفحة الواحدة. */
export const ACTIVATION_PAGE_SIZE = 200;

export interface ActivationOptions {
  readonly now: Date;
  readonly pageSize?: number;
  /** عطل عميل واحد لا يوقف البقية: يُبلَّغ بمعرّف العميل والخطأ. */
  readonly onError?: (customerId: string, error: unknown) => void;
}

export interface ActivationSummary {
  readonly activated: number;
  readonly failed: number;
}

interface LockedCustomer {
  readonly id: string;
  readonly club_id: string;
  readonly timezone: string;
}

async function lockCustomerOrSkip(tx: Tx, id: string): Promise<LockedCustomer | undefined> {
  const rows = await tx.$queryRaw<LockedCustomer[]>`
    SELECT c.id::text AS id, c.club_id::text AS club_id, k.timezone
    FROM customers c JOIN clubs k ON k.id = c.club_id
    WHERE c.id = ${id}::uuid FOR UPDATE OF c SKIP LOCKED`;
  return rows[0];
}

async function writeActivation(
  tx: Tx,
  customer: LockedCustomer,
  record: MembershipRecord,
  standing: MembershipStanding,
  now: Date,
): Promise<void> {
  const next = nextMembershipStatus(record.status, "renewal_due");
  if (!next.ok) {
    throw next.error;
  }
  if (standing.startsOn === null || standing.endsOn === null) {
    throw new DomainError("invariant", "membership.due_without_period");
  }
  const startsOn = formatPlainDate(standing.startsOn);
  const endsOn = formatPlainDate(standing.endsOn);
  const changed = await tx.$executeRaw`
    UPDATE memberships SET status = ${next.value}::membership_status, starts_on = ${startsOn}::date,
      ends_on = ${endsOn}::date, updated_at = ${now}
    WHERE id = ${record.id}::uuid AND status = 'scheduled'`;
  if (changed !== 1) {
    throw new DomainError("invariant", "membership.activation_not_written");
  }
  await writeAudit(tx, {
    clubId: customer.club_id,
    entityType: "membership",
    entityId: record.id,
    action: "membership_activated",
    fromState: record.status,
    toState: next.value,
    actor: "system",
    data: { startsOn, endsOn },
    at: now,
  });
}

async function activateForCustomer(
  tx: Tx,
  customerId: string,
  now: Date,
  onlyMembershipId?: string,
): Promise<number> {
  const customer = await lockCustomerOrSkip(tx, customerId);
  if (customer === undefined) {
    return 0;
  }
  // القراءة بعد القفل بلقطة جديدة (READ COMMITTED): ما كتبته دورة أخرى قبلنا يُرى مفعَّلًا
  const rows = await tx.membership.findMany({
    where: { customerId },
    select: MEMBERSHIP_RECORD_SELECT,
  });
  const today = plainDateInZone(now, customer.timezone);
  // المحجوز للمراجعة (مال معكوس) يبقى مقروءًا ساريًا ولا يُكتب له تاريخ لا رجعة فيه
  const due = membershipStandings(toMembershipRecords(rows, customer.timezone), today).filter(
    ({ record, standing }) =>
      standing.activationDue &&
      standing.hold === null &&
      (onlyMembershipId === undefined || record.id === onlyMembershipId),
  );
  for (const { record, standing } of due) {
    await writeActivation(tx, customer, record, standing, now);
  }
  return due.length;
}

/**
 * يفعّل اشتراكًا واحدًا حررته معاملة المستدعي (إغلاق حادثة عكس، القرار 157) إن حان دوره، فتُكتب مدته
 * معها ولا تنتظر العامل. القفل هنا ينتظر ولا يتخطى: من سبقنا (العامل أو تسوية) يُنهي عمله ثم نقرأ ما كتب.
 * يرجع هل كُتب. مجدول آخر للعميل لا يُمس.
 */
export async function activateReleasedMembership(
  tx: Tx,
  target: { readonly customerId: string; readonly membershipId: string; readonly now: Date },
): Promise<boolean> {
  await lockCustomer(tx, target.customerId);
  return (await activateForCustomer(tx, target.customerId, target.now, target.membershipId)) === 1;
}

async function nextCustomers(db: Db, after: string | null, limit: number): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT m.customer_id AS key, m.customer_id::text AS id FROM memberships m
    WHERE m.status = 'scheduled' AND (${after}::uuid IS NULL OR m.customer_id > ${after}::uuid)
    ORDER BY m.customer_id LIMIT ${limit}`;
  return rows.map((row) => row.id);
}

/**
 * يفعّل كل تجديد مستحق ويرجع العدد. يمر على العملاء ذوي المجدول صفحة بعد صفحة بترتيب معرّفهم، فينتهي
 * دائمًا ولو بقي المجدول مجدولًا. إعادته بلا أثر، وتشغيله مرتين معًا لا يكرر تفعيلًا.
 */
export async function activateScheduledMemberships(
  db: Db,
  options: ActivationOptions,
): Promise<ActivationSummary> {
  const pageSize = options.pageSize ?? ACTIVATION_PAGE_SIZE;
  let activated = 0;
  let failed = 0;
  let after: string | null = null;
  for (;;) {
    const page = await nextCustomers(db, after, pageSize);
    for (const customerId of page) {
      try {
        activated += await ensureTransaction(db, (tx) =>
          activateForCustomer(tx, customerId, options.now),
        );
      } catch (error) {
        failed += 1;
        options.onError?.(customerId, error);
      }
    }
    after = page.at(-1) ?? null;
    if (page.length < pageSize) {
      return { activated, failed };
    }
  }
}
