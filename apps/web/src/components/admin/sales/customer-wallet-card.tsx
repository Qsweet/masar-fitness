"use client";

import { useRef, useState, useTransition, type SyntheticEvent } from "react";
import type { WalletSummaryView } from "@masar/db";
import { Card, Facts } from "@/components/admin/ui/kit";
import buttonStyles from "@/components/admin/ui/buttons.module.css";
import formStyles from "@/components/admin/ui/forms.module.css";
import { cx } from "@/lib/cx";
import { formatNumber, joinMoney, RIYAL_SIGN } from "@/i18n/format";
import {
  creditCustomerWalletAction,
  type WalletAdminActionFeedback,
} from "@/server/admin/actions/sales-wallet";
import salesStyles from "./sales.module.css";

const HALALA_PER_SAR = 100;
const RECENT_ENTRIES_LIMIT = 5;

function sarLabel(minor: number): string {
  return joinMoney(
    { amount: formatNumber(Math.round(minor / HALALA_PER_SAR)), unit: RIYAL_SIGN },
    "ar",
  );
}

/** حالة نموذج إضافة الرصيد وإرساله، مع معرّف إرسال يمنع الإضافة المكررة. */
function useWalletCreditSubmit() {
  const [feedback, setFeedback] = useState<WalletAdminActionFeedback | null>(null);
  const [pending, startTransition] = useTransition();
  /**
   * معرّف الإرسال: يبقى نفسه للضغطة المكررة ولإعادة المحاولة بعد فشل، فلا يُضاف الرصيد مرتين،
   * ويتجدد بعد النجاح فقط. يُولَّد عند الإرسال لا عند الرسم حتى لا يختلف رسم الخادم عن المتصفح.
   */
  const requestId = useRef<string | null>(null);

  function onSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    requestId.current ??= crypto.randomUUID();
    data.set("requestId", requestId.current);
    startTransition(async () => {
      const res = await creditCustomerWalletAction(data);
      setFeedback(res);
      if (res.ok) {
        requestId.current = null;
        form.reset();
      }
    });
  }

  return { feedback, pending, onSubmit };
}

function WalletCreditForm({ customerId }: { readonly customerId: string }) {
  const { feedback, pending, onSubmit } = useWalletCreditSubmit();

  return (
    <form className={formStyles.inlineForm} onSubmit={onSubmit}>
      <input type="hidden" name="customerId" value={customerId} />
      <label className={formStyles.field}>
        <span className={formStyles.label}>مبلغ الإضافة ({RIYAL_SIGN})</span>
        <input
          name="amountSar"
          type="number"
          dir="ltr"
          min={1}
          max={10000}
          required
          placeholder="100"
          className={formStyles.input}
        />
      </label>
      <label className={formStyles.field}>
        <span className={formStyles.label}>نوع الرصيد</span>
        <select name="creditType" defaultValue="balance" className={formStyles.input}>
          <option value="balance">رصيد أساسي (تسوية/استرداد)</option>
          <option value="bonus">رصيد مكافآت (Bonus)</option>
        </select>
      </label>
      <label className={formStyles.field}>
        <span className={formStyles.label}>سبب التسوية</span>
        <input
          name="note"
          maxLength={160}
          placeholder="تعويض أو مكافأة ولاء"
          className={formStyles.input}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className={cx(buttonStyles.button, buttonStyles.primary)}
      >
        {pending ? "جارٍ التنفيذ..." : "إضافة رصيد مدقّق"}
      </button>
      {feedback === null ? null : (
        <p className={salesStyles.note} role="status">
          {feedback.message}
        </p>
      )}
    </form>
  );
}

/** بطاقة محفظة العميل داخل ملف العميل (`/admin/sales/customers/[id]`): الرصيد + آخر الحركات + إضافة رصيد مدقّق. */
export function CustomerWalletCard({
  customerId,
  wallet,
  canCredit,
}: {
  readonly customerId: string;
  readonly wallet: WalletSummaryView | null;
  readonly canCredit: boolean;
}) {
  const balanceMinor = wallet?.balanceMinor ?? 0;
  const bonusMinor = wallet?.bonusBalanceMinor ?? 0;
  const entries = wallet?.entries.slice(0, RECENT_ENTRIES_LIMIT) ?? [];

  return (
    <Card title="محفظة العميل الإلكترونية">
      <div className={salesStyles.stack}>
        <Facts
          items={[
            ["الرصيد الأساسي", sarLabel(balanceMinor)],
            ["رصيد المكافآت (Bonus)", sarLabel(bonusMinor)],
            ["الإجمالي القابل للصرف", sarLabel(balanceMinor + bonusMinor)],
          ]}
        />
        {entries.length === 0 ? (
          <p className={salesStyles.note}>لا توجد حركات مسجّلة في دفتر أستاذ المحفظة بعد.</p>
        ) : (
          <Facts
            items={entries.map((entry) => [
              `${entry.entryKind} · ${entry.note ?? "حركة محفظة"}`,
              `${sarLabel(entry.amountMinor + entry.bonusAmountMinor)} (الرصيد: ${sarLabel(entry.balanceAfterMinor + entry.bonusBalanceAfterMinor)})`,
            ])}
          />
        )}
        {canCredit ? <WalletCreditForm customerId={customerId} /> : null}
      </div>
    </Card>
  );
}
