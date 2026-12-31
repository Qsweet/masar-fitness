import "server-only";
import {
  debitWalletLedger,
  inTransaction,
  secondPlanBlock,
  settleInTransaction,
  type Db,
  type MarkOrderPaidInput,
  type PaidOrder,
  type Tx,
} from "@masar/db";
import { DomainError, err, ok, type Result } from "@masar/domain";

export const WALLET_PROVIDER = "masar_wallet";

export interface WalletOrderPayInput {
  readonly publicToken: string;
  readonly customerId: string;
  readonly now: Date;
}

export interface WalletPaidOrder {
  readonly orderId: string;
  readonly reference: string;
}

/** خطوة التسوية داخل المعاملة. تُحقن في الاختبار وحده لإثبات التراجع عن الخصم عند رفضها. */
export type SettleStep = (
  tx: Tx,
  input: MarkOrderPaidInput,
) => Promise<Result<PaidOrder, DomainError>>;

interface LockedPayableOrder {
  readonly id: string;
  readonly customer_id: string;
  readonly reference: string;
  readonly status: string;
  /** المطلوب الآن: الإجمالي، أو الدفعة الأولى لطلب مقسَّط. */
  readonly due_minor: number;
  readonly currency: string;
  readonly expires_at: Date;
}

/**
 * يُرمى داخل المعاملة لتتراجع كلها (الخصم وقيد الدفتر وما كتبته التسوية المرفوضة). يكافئ `abort`
 * في `packages/db/src/commerce/transaction.ts` غير المصدَّرة من `@masar/db`: إرجاع `err` من
 * `inTransaction` يعتمد ما كُتب قبله، فكان الرصيد يُخصم والطلب يبقى غير مدفوع.
 */
class WalletPaymentRollback extends Error {
  readonly error: DomainError;

  constructor(error: DomainError) {
    super(error.message, { cause: error });
    this.name = "WalletPaymentRollback";
    this.error = error;
  }
}

async function lockOrderByToken(
  tx: Tx,
  publicToken: string,
): Promise<LockedPayableOrder | undefined> {
  const rows = await tx.$queryRaw<LockedPayableOrder[]>`
    SELECT id::text AS id, customer_id::text AS customer_id, reference, status::text AS status,
      COALESCE(first_payment_minor, total_minor) AS due_minor, currency, expires_at
    FROM orders WHERE public_token = ${publicToken} FOR UPDATE`;
  return rows[0];
}

/** محاولة دفع حيّة عند بوابة (القاعدة نفسها في `findLiveAttempt`). تُقرأ بعد قفل الطلب. */
async function hasLiveGatewayAttempt(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT a.id::text AS id FROM payment_attempts a
    WHERE a.order_id = ${orderId}::uuid AND payment_attempt_is_live(a.status, a.settled_at)
    LIMIT 1`;
  return rows.length > 0;
}

function isPayableBy(order: LockedPayableOrder | undefined, input: WalletOrderPayInput): boolean {
  return (
    order?.customer_id === input.customerId &&
    order.status === "pending_payment" &&
    order.expires_at > input.now
  );
}

async function payLockedOrder(
  tx: Tx,
  input: WalletOrderPayInput,
  settle: SettleStep,
): Promise<Result<WalletPaidOrder, DomainError>> {
  const order = await lockOrderByToken(tx, input.publicToken);
  if (order === undefined || !isPayableBy(order, input)) {
    return err(new DomainError("conflict", "order.not_payable"));
  }
  if (await hasLiveGatewayAttempt(tx, order.id)) {
    return err(new DomainError("conflict", "payment.attempt_in_progress"));
  }
  const block = await secondPlanBlock(tx, order.id);
  if (block !== null) {
    return err(block);
  }
  const wallet = await tx.walletAccount.findUnique({
    where: { customerId: input.customerId },
    select: { id: true },
  });
  if (wallet === null) {
    return err(new DomainError("conflict", "wallet.insufficient_balance"));
  }
  const debit = await debitWalletLedger(tx, {
    walletId: wallet.id,
    orderTotalMinor: order.due_minor,
    orderId: order.id,
    idempotencyKey: `wallet-order:${order.id}`,
    note: `سداد الطلب ${order.reference}`,
  });
  if (!debit.ok) {
    return debit;
  }
  const paid = await settle(tx, {
    orderId: order.id,
    payment: {
      provider: WALLET_PROVIDER,
      providerPaymentId: `wallet:${order.id}`,
      amountMinor: order.due_minor,
      currency: order.currency,
    },
    actor: "system",
    now: input.now,
  });
  if (!paid.ok) {
    throw new WalletPaymentRollback(paid.error);
  }
  return ok({ orderId: order.id, reference: order.reference });
}

/**
 * يسدّد طلبًا معلّقًا بالكامل من رصيد المحفظة في معاملة واحدة. الترتيب: قفل الطلب ← فحص حالته
 * وملكيته ومهلته تحت القفل ← رفضه إن كانت له محاولة بوابة حيّة (حتى لا يُحصَّل مرتين) ← قفل
 * المحفظة والخصم ← التسوية. أي رفض قبل الخصم لا يكتب شيئًا، ورفض التسوية بعده يتراجع عن الخصم.
 */
export async function payOrderFromWallet(
  db: Db,
  input: WalletOrderPayInput,
  settle: SettleStep = settleInTransaction,
): Promise<Result<WalletPaidOrder, DomainError>> {
  try {
    return await inTransaction(db, (tx) => payLockedOrder(tx, input, settle));
  } catch (error) {
    if (error instanceof WalletPaymentRollback) {
      return err(error.error);
    }
    throw error;
  }
}
