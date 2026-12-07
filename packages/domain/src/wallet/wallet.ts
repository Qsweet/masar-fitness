import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";

/** الحد الأدنى لشحن المحفظة (100 ريال = 10,000 هللة) أو 1 ريال للفاتورة؛ نضبط الحد الأدنى للشحن 50 ريالاً. */
export const WALLET_MIN_TOPUP_MINOR = 5_000;
/** الحد الأقصى للشحنة الواحدة (5,000 ريال = 500,000 هللة) كضابط امتثال ومخاطر. */
export const WALLET_MAX_TOPUP_MINOR = 500_000;
const PRESET_100_SAR = 10_000;
const PRESET_250_SAR = 25_000;
const PRESET_500_SAR = 50_000;
const PRESET_1000_SAR = 100_000;
/** الباقات السريعة المقترحة بالهللات (100، 250، 500، 1000 ريال). */
export const WALLET_TOPUP_PRESETS_MINOR = [
  PRESET_100_SAR,
  PRESET_250_SAR,
  PRESET_500_SAR,
  PRESET_1000_SAR,
] as const;
/** صلاحية رمز التحقق OTP بالدقائق والحد الأقصى للمحاولات. */
export const CUSTOMER_OTP_TTL_MINUTES = 5;
export const CUSTOMER_OTP_MAX_ATTEMPTS = 5;

export const WALLET_ENTRY_KINDS = [
  "topup_settled",
  "order_debit",
  "order_refund_credit",
  "bonus_credit",
  "admin_adjustment",
] as const;

export type WalletEntryKind = (typeof WALLET_ENTRY_KINDS)[number];

export interface WalletBalanceSnapshot {
  readonly balanceMinor: number;
  readonly bonusBalanceMinor: number;
  readonly currency: "SAR";
}

export interface WalletDebitPlan {
  readonly mainDebitMinor: number;
  readonly bonusDebitMinor: number;
  readonly nextBalanceMinor: number;
  readonly nextBonusBalanceMinor: number;
}

/** إجمالي الرصيد القابل للإنفاق داخل النادي ويلا ستارت والمتجر (أساسي + مكافأة). */
export function totalSpendableMinor(wallet: WalletBalanceSnapshot): number {
  return wallet.balanceMinor + wallet.bonusBalanceMinor;
}

/** يتحقق من مبلغ شحن المحفظة بالهللات ضمن الحدود المسموحة (مغلق النطاق — SAR فقط). */
export function validateWalletTopupAmount(amountMinor: number): Result<number, DomainError> {
  if (!Number.isSafeInteger(amountMinor)) {
    return err(new DomainError("validation", "wallet.amount_invalid"));
  }
  if (amountMinor < WALLET_MIN_TOPUP_MINOR) {
    return err(new DomainError("validation", "wallet.topup_below_minimum"));
  }
  if (amountMinor > WALLET_MAX_TOPUP_MINOR) {
    return err(new DomainError("validation", "wallet.topup_above_maximum"));
  }
  return ok(amountMinor);
}

/**
 * يحسب خطة الخصم الذرّية من المحفظة عند سداد طلب:
 * - يخصم أولاً من رصيد المكافأة (`bonusBalanceMinor`) ثم من الرصيد الأساسي (`balanceMinor`)
 * - يمنع أي رصيد سالب بشكل قاطع.
 */
export function decideWalletDebit(
  wallet: WalletBalanceSnapshot,
  orderTotalMinor: number,
): Result<WalletDebitPlan, DomainError> {
  if (!Number.isSafeInteger(orderTotalMinor) || orderTotalMinor <= 0) {
    return err(new DomainError("validation", "wallet.amount_invalid"));
  }
  const available = totalSpendableMinor(wallet);
  if (available < orderTotalMinor) {
    return err(new DomainError("conflict", "wallet.insufficient_balance"));
  }
  const bonusDebitMinor = Math.min(wallet.bonusBalanceMinor, orderTotalMinor);
  const mainDebitMinor = orderTotalMinor - bonusDebitMinor;
  return ok({
    mainDebitMinor,
    bonusDebitMinor,
    nextBalanceMinor: wallet.balanceMinor - mainDebitMinor,
    nextBonusBalanceMinor: wallet.bonusBalanceMinor - bonusDebitMinor,
  });
}
