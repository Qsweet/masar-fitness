"use client";

import { joinMoney, RIYAL_SIGN } from "@/i18n/format";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/button-link";
import type { Locale } from "@/i18n/locales";
import { payOrderWithWalletAction } from "@/server/wallet/actions";
import reviewStyles from "./order-review.module.css";

const HALALA_PER_SAR = 100;

function formatSar(minor: number, isArabic: boolean): string {
  const sar = (minor / HALALA_PER_SAR).toFixed(2).replace(/\.00$/, "");
  return joinMoney({ amount: sar, unit: RIYAL_SIGN }, isArabic ? "ar" : "en");
}

interface WalletPayBoxProps {
  readonly token: string;
  readonly locale: Locale;
  readonly balanceMinor: number;
  readonly orderTotalMinor: number;
}

/** صندوق السداد المباشر من محفظة مسار الأبطال داخل صفحة إتمام الطلب (`/checkout/orders/[token]`). */
export function WalletPayBox({ token, locale, balanceMinor, orderTotalMinor }: WalletPayBoxProps) {
  const router = useRouter();
  const isArabic = locale === "ar";
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canCover = balanceMinor >= orderTotalMinor;

  function handlePay() {
    setMessage(null);
    startTransition(async () => {
      const res = await payOrderWithWalletAction(token, locale);
      setMessage(res.message);
      if (res.ok) {
        router.refresh();
      }
    });
  }

  return (
    <section className={reviewStyles.panel} aria-label={isArabic ? "الدفع بالمحفظة" : "Wallet Pay"}>
      <h2 className={reviewStyles.panelTitle}>
        {isArabic ? "الدفع الفوري من محفظة مسار" : "Pay with Masar Wallet"}
      </h2>
      <p>
        {isArabic
          ? `رصيدك الحالي المتاح: ${formatSar(balanceMinor, true)}`
          : `Available wallet balance: ${formatSar(balanceMinor, false)}`}
      </p>
      {canCover ? (
        <button
          type="button"
          disabled={pending}
          className={buttonClass("primary", true)}
          onClick={handlePay}
        >
          {pending
            ? isArabic
              ? "جارٍ السداد من المحفظة..."
              : "Settling from wallet..."
            : isArabic
              ? `ادفع ${formatSar(orderTotalMinor, true)} من محفظة مسار`
              : `Pay ${formatSar(orderTotalMinor, false)} from Masar Wallet`}
        </button>
      ) : (
        <p style={{ fontSize: "0.88rem", opacity: 0.8 }}>
          {isArabic
            ? `يلزم ${formatSar(orderTotalMinor - balanceMinor, true)} إضافية للسداد الكامل بالمحفظة — يمكنك الشحن من صفحة حسابي أو السداد بالبطاقة أدناه.`
            : `You need ${formatSar(orderTotalMinor - balanceMinor, false)} more for full wallet settlement — top up in My Account or pay by card below.`}
        </p>
      )}
      {message === null ? null : (
        <p role="status" style={{ fontSize: "0.88rem", marginTop: "0.5rem" }}>
          {message}
        </p>
      )}
    </section>
  );
}
