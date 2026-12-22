import {
  DomainError,
  decideWalletDebit,
  err,
  ok,
  type Result,
  type WalletEntryKind,
} from "@masar/domain";
import type { Db } from "../client";
import { ensureTransaction, type Tx } from "../commerce/transaction";

export interface WalletEntryView {
  readonly id: string;
  readonly entryKind: string;
  readonly amountMinor: number;
  readonly bonusAmountMinor: number;
  readonly balanceAfterMinor: number;
  readonly bonusBalanceAfterMinor: number;
  readonly referenceType: string | null;
  readonly referenceId: string | null;
  readonly note: string | null;
  readonly createdAt: Date;
}

export interface WalletSummaryView {
  readonly walletId: string;
  readonly balanceMinor: number;
  readonly bonusBalanceMinor: number;
  readonly currency: "SAR";
  readonly entries: readonly WalletEntryView[];
}

export interface WalletMutationOutcome {
  readonly balanceMinor: number;
  readonly bonusBalanceMinor: number;
  readonly replayed: boolean;
}

interface LockedWalletRow {
  readonly id: string;
  readonly balance_minor: number;
  readonly bonus_balance_minor: number;
}

async function lockWalletForUpdate(tx: Tx, walletId: string): Promise<LockedWalletRow | null> {
  const rows = await tx.$queryRaw<LockedWalletRow[]>`
    SELECT id, balance_minor, bonus_balance_minor
    FROM wallet_accounts
    WHERE id = ${walletId}::uuid
    FOR UPDATE`;
  return rows[0] ?? null;
}

async function findReplayedEntry(
  tx: Tx,
  idempotencyKey: string,
): Promise<WalletMutationOutcome | null> {
  const existing = await tx.walletLedgerEntry.findUnique({
    where: { idempotencyKey },
    select: { balanceAfterMinor: true, bonusBalanceAfterMinor: true },
  });
  if (existing === null) {
    return null;
  }
  return {
    balanceMinor: existing.balanceAfterMinor,
    bonusBalanceMinor: existing.bonusBalanceAfterMinor,
    replayed: true,
  };
}

/** يُنشئ محفظة العميل أو يعيدها بشكل آمن ومتزامن (`ON CONFLICT DO NOTHING`). */
export async function getOrCreateWalletAccount(
  db: Db | Tx,
  clubId: string,
  customerId: string,
): Promise<{
  readonly id: string;
  readonly balanceMinor: number;
  readonly bonusBalanceMinor: number;
}> {
  return db.walletAccount.upsert({
    where: { customerId },
    update: {},
    create: { clubId, customerId, currency: "SAR", balanceMinor: 0, bonusBalanceMinor: 0 },
    select: { id: true, balanceMinor: true, bonusBalanceMinor: true },
  });
}

export interface CreditWalletInput {
  readonly clubId: string;
  readonly customerId: string;
  readonly entryKind: Exclude<WalletEntryKind, "order_debit">;
  readonly amountMinor: number;
  readonly bonusAmountMinor?: number;
  readonly idempotencyKey: string;
  readonly referenceType?: string;
  readonly referenceId?: string;
  readonly note?: string;
}

/**
 * يضيف رصيدًا إلى المحفظة ذرّيًا مع قفل `FOR UPDATE` ومفتاح `idempotencyKey` لمنع التكرار.
 * يقبل `Db` فيفتح معاملته، أو معاملة مفتوحة بـ`inTransaction` فيكتب داخلها: ما يكتبه المستدعي معها
 * (سطر التدقيق مثلًا) يُعتمد مع القيد أو يتراجع معه.
 */
export async function creditWalletLedger(
  client: Db | Tx,
  input: CreditWalletInput,
): Promise<Result<WalletMutationOutcome, DomainError>> {
  const bonus = input.bonusAmountMinor ?? 0;
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0 || bonus < 0) {
    return err(new DomainError("validation", "wallet.amount_invalid"));
  }
  const account = await getOrCreateWalletAccount(client, input.clubId, input.customerId);
  return ensureTransaction(client, (tx) => applyCredit(tx, account.id, input, bonus));
}

async function applyCredit(
  tx: Tx,
  walletId: string,
  input: CreditWalletInput,
  bonus: number,
): Promise<Result<WalletMutationOutcome, DomainError>> {
  const replayed = await findReplayedEntry(tx, input.idempotencyKey);
  if (replayed !== null) {
    return ok(replayed);
  }
  const locked = await lockWalletForUpdate(tx, walletId);
  if (locked === null) {
    return err(new DomainError("not_found", "wallet.not_found"));
  }
  const nextBalance = locked.balance_minor + input.amountMinor;
  const nextBonus = locked.bonus_balance_minor + bonus;
  await tx.walletAccount.update({
    where: { id: locked.id },
    data: { balanceMinor: nextBalance, bonusBalanceMinor: nextBonus },
  });
  await tx.walletLedgerEntry.create({
    data: {
      walletId: locked.id,
      entryKind: input.entryKind,
      amountMinor: input.amountMinor,
      bonusAmountMinor: bonus,
      balanceAfterMinor: nextBalance,
      bonusBalanceAfterMinor: nextBonus,
      idempotencyKey: input.idempotencyKey,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      note: input.note ?? null,
    },
  });
  return ok({ balanceMinor: nextBalance, bonusBalanceMinor: nextBonus, replayed: false });
}

export interface DebitWalletInput {
  readonly walletId: string;
  readonly orderTotalMinor: number;
  readonly idempotencyKey: string;
  readonly orderId: string;
  readonly note?: string;
}

/** يخصم قيمة طلب من المحفظة ذرّيًا داخل قفل `FOR UPDATE` وبحماية `idempotencyKey`. */
export async function debitWalletLedger(
  tx: Tx,
  input: DebitWalletInput,
): Promise<Result<WalletMutationOutcome, DomainError>> {
  const replayed = await findReplayedEntry(tx, input.idempotencyKey);
  if (replayed !== null) {
    return ok(replayed);
  }
  const locked = await lockWalletForUpdate(tx, input.walletId);
  if (locked === null) {
    return err(new DomainError("not_found", "wallet.not_found"));
  }
  const plan = decideWalletDebit(
    {
      balanceMinor: locked.balance_minor,
      bonusBalanceMinor: locked.bonus_balance_minor,
      currency: "SAR",
    },
    input.orderTotalMinor,
  );
  if (!plan.ok) {
    return plan;
  }
  await tx.walletAccount.update({
    where: { id: locked.id },
    data: {
      balanceMinor: plan.value.nextBalanceMinor,
      bonusBalanceMinor: plan.value.nextBonusBalanceMinor,
    },
  });
  await tx.walletLedgerEntry.create({
    data: {
      walletId: locked.id,
      entryKind: "order_debit",
      amountMinor: -plan.value.mainDebitMinor,
      bonusAmountMinor: -plan.value.bonusDebitMinor,
      balanceAfterMinor: plan.value.nextBalanceMinor,
      bonusBalanceAfterMinor: plan.value.nextBonusBalanceMinor,
      idempotencyKey: input.idempotencyKey,
      referenceType: "order",
      referenceId: input.orderId,
      note: input.note ?? null,
    },
  });
  return ok({
    balanceMinor: plan.value.nextBalanceMinor,
    bonusBalanceMinor: plan.value.nextBonusBalanceMinor,
    replayed: false,
  });
}

const DEFAULT_LEDGER_LIMIT = 8;

/** يقرأ ملخص محفظة العميل وآخر حركات دفتر الأستاذ. */
export async function readWalletSummary(
  db: Db,
  customerId: string,
  limit: number = DEFAULT_LEDGER_LIMIT,
): Promise<WalletSummaryView | null> {
  const account = await db.walletAccount.findUnique({
    where: { customerId },
    include: {
      entries: { orderBy: { createdAt: "desc" }, take: limit },
    },
  });
  if (account === null) {
    return null;
  }
  return {
    walletId: account.id,
    balanceMinor: account.balanceMinor,
    bonusBalanceMinor: account.bonusBalanceMinor,
    currency: "SAR",
    entries: account.entries,
  };
}
