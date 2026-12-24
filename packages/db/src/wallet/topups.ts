/**
 * شحن المحفظة عبر البوابة: المطالبة بالفحص، وتطبيق لقطة المزوّد. استدعاء الشبكة خارج هذا الملف:
 * لا قفل صف يُحمل أثناءه. القرار في المجال (`decideTopup`)، وهنا كتابته ذرّيًا.
 */
import {
  DomainError,
  decideTopup,
  err,
  ok,
  type IncidentKind,
  type IncidentNote,
  type ProviderSessionSnapshot,
  type Result,
  type TopupStatus,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit } from "../commerce/audit";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import type { WalletTopup } from "../generated/prisma/client";
import { creditWalletLedger } from "./ledger";

const AUDIT_ENTITY = "wallet_account";
const ALERT_ACTION_PREFIX = "wallet_topup_";
const MS_PER_SECOND = 1_000;

export interface TopupRef {
  readonly id: string;
  readonly providerSessionId: string;
}

export interface ClaimTopupsInput {
  readonly provider: string;
  readonly now: Date;
  readonly limit: number;
}

export interface ClaimPendingTopupsInput extends ClaimTopupsInput {
  /** أقصر فاصل بين فحصين للشحن نفسه، ويتضاعف حتى السقف. */
  readonly baseIntervalMs: number;
  readonly maxIntervalMs: number;
  /** ما نُبّه إليه وبقي معلّقًا: لا يُفحص إلا إن فُحص آخر مرة قبل هذا الوقت… */
  readonly alertedCheckedBefore: Date;
  /** …وأُنشئ بعد هذا، ثم يتوقف فحصه الدوري. الإشعار وعودة العميل يفحصانه دائمًا. */
  readonly alertedCreatedAfter: Date;
}

export interface ClaimClosedTopupsInput extends ClaimTopupsInput {
  /** لا يُعاد فحص ما سُوّي أو انتهى قبل هذا الوقت. */
  readonly closedAfter: Date;
  readonly checkedBefore: Date;
}

export interface TopupOutcome {
  readonly topupId: string;
  readonly previousStatus: TopupStatus;
  readonly status: TopupStatus;
  /** ما نُبّه إليه الآن أول مرة، لا مع كل فحص. */
  readonly openedAlerts: readonly IncidentKind[];
}

interface ClaimedRow {
  readonly id: string;
  readonly provider_session_id: string;
  readonly checked_at: Date;
}

/** الأقدم فحصًا أولًا: `RETURNING` لا يضمن ترتيبًا. */
function toRefs(rows: readonly ClaimedRow[]): TopupRef[] {
  return [...rows]
    .sort((a, b) => a.checked_at.getTime() - b.checked_at.getTime())
    .map((row) => ({ id: row.id, providerSessionId: row.provider_session_id }));
}

/**
 * يطالب بدفعة من الشحنات المعلّقة المستحقة للفحص. `updated_at` هو وقت آخر فحص (لا عمود جديد): صف لم
 * يُفحص قط وقته وقت إنشائه، فالأقدم أولًا، وما فُحص يرجع إلى آخر الصف فلا يحجب غيره. الفاصل يساوي
 * عمر الشحن عند آخر فحص، فيتضاعف من الأساس حتى السقف.
 * الاختيار في CTE مستقل فيجري مرة واحدة: داخل `IN (SELECT …)` قد يُعاد لكل صف فيتجاوز `limit` (ENG-093).
 *
 * شحن نُبّهت إليه الإدارة (مبلغ لا يطابق أو مال مردود) لا يحسمه الفحص الآلي: يتباطأ ثم يتوقف، ويبقى
 * `pending` فلا يُغلق مال محتمل بلا قراءة. التنبيه يُعرف من سطره في التدقيق، بفهرس الكيان.
 */
export async function claimPendingTopups(
  db: Db,
  input: ClaimPendingTopupsInput,
): Promise<TopupRef[]> {
  const base = input.baseIntervalMs / MS_PER_SECOND;
  const max = input.maxIntervalMs / MS_PER_SECOND;
  const rows = await db.$queryRaw<ClaimedRow[]>`
    WITH due AS MATERIALIZED (
      SELECT id, updated_at FROM wallet_topups
      WHERE provider = ${input.provider} AND status = 'pending' AND provider_session_id IS NOT NULL
        AND updated_at <= ${input.now}::timestamptz - LEAST(
          make_interval(secs => ${max}::double precision),
          GREATEST(make_interval(secs => ${base}::double precision), updated_at - created_at))
        AND ((updated_at <= ${input.alertedCheckedBefore} AND created_at >= ${input.alertedCreatedAfter})
          OR NOT EXISTS (
            SELECT 1 FROM audit_logs a
            WHERE a.entity_type = ${AUDIT_ENTITY} AND a.entity_id = wallet_topups.customer_id
              AND a.actor = 'provider' AND a.data->>'topupId' = wallet_topups.id::text))
      ORDER BY updated_at, id
      LIMIT ${input.limit}
      FOR UPDATE SKIP LOCKED)
    UPDATE wallet_topups t SET updated_at = ${input.now} FROM due WHERE t.id = due.id
    RETURNING t.id::text AS id, t.provider_session_id, due.updated_at AS checked_at`;
  return toRefs(rows);
}

/** شحنات حُسمت حديثًا: المسوّى قد يُعكس عند المزوّد، والمنتهي قد تصله دفعة متأخرة ضاع إشعارها. */
export async function claimClosedTopups(
  db: Db,
  input: ClaimClosedTopupsInput,
): Promise<TopupRef[]> {
  const rows = await db.$queryRaw<ClaimedRow[]>`
    WITH due AS MATERIALIZED (
      SELECT id, updated_at FROM wallet_topups
      WHERE provider = ${input.provider} AND status IN ('settled', 'expired', 'failed')
        AND provider_session_id IS NOT NULL
        AND COALESCE(settled_at, created_at) >= ${input.closedAfter}
        AND updated_at <= ${input.checkedBefore}
      ORDER BY updated_at, id
      LIMIT ${input.limit}
      FOR UPDATE SKIP LOCKED)
    UPDATE wallet_topups t SET updated_at = ${input.now} FROM due WHERE t.id = due.id
    RETURNING t.id::text AS id, t.provider_session_id, due.updated_at AS checked_at`;
  return toRefs(rows);
}

/** تنبيهات الشحن المكتوبة منذ `since`: أسطر المزوّد على المحافظ، لا إضافة الموظف رصيدًا. */
export function countWalletTopupAlerts(db: Db, clubId: string, since: Date): Promise<number> {
  return db.auditLog.count({
    where: {
      clubId,
      entityType: AUDIT_ENTITY,
      actor: "provider",
      action: { startsWith: ALERT_ACTION_PREFIX },
      createdAt: { gte: since },
    },
  });
}

export async function findTopupBySession(
  db: Db,
  provider: string,
  providerSessionId: string,
): Promise<TopupRef | undefined> {
  const row = await db.walletTopup.findUnique({
    where: { provider_providerSessionId: { provider, providerSessionId } },
    select: { id: true },
  });
  return row === null ? undefined : { id: row.id, providerSessionId };
}

/** يقفل صف الشحن: تسويتان متوازيتان تتتابعان، والثانية ترى ما كتبته الأولى. */
async function lockTopup(tx: Tx, topupId: string): Promise<WalletTopup | null> {
  await tx.$queryRaw`SELECT id FROM wallet_topups WHERE id = ${topupId}::uuid FOR UPDATE`;
  return tx.walletTopup.findUnique({ where: { id: topupId } });
}

/**
 * ينبّه الإدارة مرة لكل نوع: سطر في سجل التدقيق على محفظة العميل. جدول `payment_incidents` لا يقبل
 * حادثة بلا طلب (`order_id` إلزامي ومحفّزه يطابقه)، والشحن بلا طلب. الفحص تحت قفل صف الشحن فلا يتكرر.
 */
async function openTopupAlert(
  tx: Tx,
  topup: WalletTopup,
  note: IncidentNote,
  now: Date,
): Promise<boolean> {
  const action = `${ALERT_ACTION_PREFIX}${note.kind}`;
  const existing = await tx.auditLog.findFirst({
    where: {
      entityType: AUDIT_ENTITY,
      entityId: topup.customerId,
      action,
      data: { path: ["topupId"], equals: topup.id },
    },
    select: { id: true },
  });
  if (existing !== null) {
    return false;
  }
  await writeAudit(tx, {
    clubId: topup.clubId,
    entityType: AUDIT_ENTITY,
    // معرّف العميل كما في سطر الرصيد الإداري: لكل عميل محفظة واحدة
    entityId: topup.customerId,
    action,
    fromState: null,
    toState: null,
    actor: "provider",
    data: { ...note.data, topupId: topup.id },
    at: now,
  });
  return true;
}

/** القيد ثم تعليم الشحن مسوّى في المعاملة نفسها. رفض القيد يتراجع عن كل شيء فيبقى الشحن كما كان. */
async function creditTopup(
  tx: Tx,
  topup: WalletTopup,
  providerPaymentId: string,
  now: Date,
): Promise<void> {
  const credited = await creditWalletLedger(tx, {
    clubId: topup.clubId,
    customerId: topup.customerId,
    entryKind: "topup_settled",
    amountMinor: topup.amountMinor,
    bonusAmountMinor: topup.bonusMinor,
    idempotencyKey: topup.idempotencyKey,
    referenceType: "wallet_topup",
    referenceId: topup.id,
    note: "شحن محفظة عبر بوابة الدفع",
  });
  if (!credited.ok) {
    abort(credited.error);
  }
  await tx.walletTopup.update({
    where: { id: topup.id },
    data: { status: "settled", providerPaymentId, settledAt: now },
  });
}

async function applyLocked(
  tx: Tx,
  topup: WalletTopup,
  snapshot: ProviderSessionSnapshot,
  now: Date,
): Promise<TopupOutcome> {
  // قيد CHECK على العمود يحصر قيمه في حالات المجال الأربع
  const previousStatus = topup.status as TopupStatus;
  const decision = decideTopup({ ...topup, status: previousStatus }, snapshot);
  if (decision.credit !== null) {
    await creditTopup(tx, topup, decision.credit.paymentId, now);
  } else if (decision.close !== null) {
    await tx.walletTopup.update({ where: { id: topup.id }, data: { status: decision.close } });
  }
  const openedAlerts: IncidentKind[] = [];
  for (const note of decision.alerts) {
    if (await openTopupAlert(tx, topup, note, now)) {
      openedAlerts.push(note.kind);
    }
  }
  const status = decision.credit === null ? (decision.close ?? previousStatus) : "settled";
  return { topupId: topup.id, previousStatus, status, openedAlerts };
}

/**
 * يطبّق على الشحن ما قُرئ من المزوّد. الرصيد مرة واحدة: بقفل الصف، ثم بمفتاح الدفتر الفريد نفسه
 * (`idempotency_key` الشحن) حتى لو سبقه قيد لم يُعلَّم شحنه مسوّى.
 */
export function applyTopupSnapshot(
  db: Db,
  input: {
    readonly topupId: string;
    readonly snapshot: ProviderSessionSnapshot;
    readonly now: Date;
  },
): Promise<Result<TopupOutcome, DomainError>> {
  return inTransaction(db, async (tx) => {
    const topup = await lockTopup(tx, input.topupId);
    if (topup === null) {
      return err(new DomainError("not_found", "wallet.topup_not_found"));
    }
    return ok(await applyLocked(tx, topup, input.snapshot, input.now));
  });
}
