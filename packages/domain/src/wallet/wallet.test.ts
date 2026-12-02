import { describe, expect, it } from "vitest";
import {
  WALLET_MAX_TOPUP_MINOR,
  WALLET_MIN_TOPUP_MINOR,
  decideWalletDebit,
  totalSpendableMinor,
  validateWalletTopupAmount,
} from "./wallet";

describe("wallet domain rules (Closed-Loop SAR)", () => {
  it("يقبل مبالغ الشحن الصحيحة ضمن الحد الأدنى والأقصى ويرفض ما دونها أو فوقها", () => {
    expect(validateWalletTopupAmount(WALLET_MIN_TOPUP_MINOR).ok).toBe(true);
    expect(validateWalletTopupAmount(WALLET_MAX_TOPUP_MINOR).ok).toBe(true);
    expect(validateWalletTopupAmount(WALLET_MIN_TOPUP_MINOR - 1)).toMatchObject({
      ok: false,
      error: { reason: "wallet.topup_below_minimum" },
    });
    expect(validateWalletTopupAmount(WALLET_MAX_TOPUP_MINOR + 1)).toMatchObject({
      ok: false,
      error: { reason: "wallet.topup_above_maximum" },
    });
    expect(validateWalletTopupAmount(100.5)).toMatchObject({
      ok: false,
      error: { reason: "wallet.amount_invalid" },
    });
  });

  it("يخصم من رصيد المكافأة أولاً ثم من الرصيد الأساسي ويمنع أي رصيد سالب", () => {
    const wallet = { balanceMinor: 20_000, bonusBalanceMinor: 5_000, currency: "SAR" as const };
    expect(totalSpendableMinor(wallet)).toBe(25_000);

    const debit = decideWalletDebit(wallet, 18_000);
    expect(debit.ok).toBe(true);
    if (debit.ok) {
      expect(debit.value).toEqual({
        bonusDebitMinor: 5_000,
        mainDebitMinor: 13_000,
        nextBonusBalanceMinor: 0,
        nextBalanceMinor: 7_000,
      });
    }

    const overdraw = decideWalletDebit(wallet, 25_001);
    expect(overdraw).toMatchObject({
      ok: false,
      error: { reason: "wallet.insufficient_balance" },
    });
  });
});
