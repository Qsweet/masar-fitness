"use client";

import { joinMoney, RIYAL_SIGN } from "@/i18n/format";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { WALLET_TOPUP_PRESETS_MINOR } from "@masar/domain";
import type { MemberWalletEntryRow, MemberWalletSnapshot } from "@/server/account/lookup";
import { createWalletTopupAction } from "@/server/wallet/actions";
import styles from "./member-wallet-card.module.css";

const HALALA_PER_SAR = 100;

function formatPreset(minor: number, isArabic: boolean): string {
  const sar = minor / HALALA_PER_SAR;
  return joinMoney({ amount: String(sar), unit: RIYAL_SIGN }, isArabic ? "ar" : "en");
}

function kindLabel(kind: string, isArabic: boolean): string {
  const ar: Record<string, string> = {
    topup_settled: "شحن محفظة",
    order_debit: "سداد اشتراك / طلب",
    order_refund_credit: "استرداد رصيد",
    bonus_credit: "رصيد مكافأة",
    admin_adjustment: "تسوية إدارية",
  };
  const en: Record<string, string> = {
    topup_settled: "Wallet Top-up",
    order_debit: "Order Payment",
    order_refund_credit: "Refund Credit",
    bonus_credit: "Bonus Credit",
    admin_adjustment: "Admin Adjustment",
  };
  return (isArabic ? ar[kind] : en[kind]) ?? kind;
}

function WalletTopupControls({
  selectedPreset,
  isArabic,
  pending,
  onSelect,
  onTopup,
}: {
  readonly selectedPreset: number;
  readonly isArabic: boolean;
  readonly pending: boolean;
  readonly onSelect: (minor: number) => void;
  readonly onTopup: () => void;
}) {
  return (
    <div className={styles.topupRow}>
      <div
        className={styles.presets}
        role="radiogroup"
        aria-label={isArabic ? "مبلغ الشحن" : "Top-up amount"}
      >
        {WALLET_TOPUP_PRESETS_MINOR.map((minor) => (
          <button
            key={minor}
            type="button"
            role="radio"
            aria-checked={selectedPreset === minor}
            className={selectedPreset === minor ? styles.presetActive : styles.preset}
            onClick={() => {
              onSelect(minor);
            }}
          >
            {formatPreset(minor, isArabic)}
          </button>
        ))}
      </div>
      <button type="button" disabled={pending} className={styles.topupBtn} onClick={onTopup}>
        {pending
          ? isArabic
            ? "جارٍ التجهيز..."
            : "Processing..."
          : isArabic
            ? `شحن ${formatPreset(selectedPreset, true)}`
            : `Top up ${formatPreset(selectedPreset, false)}`}
      </button>
    </div>
  );
}

function WalletLedgerList({
  entries,
  isArabic,
}: {
  readonly entries: readonly MemberWalletEntryRow[];
  readonly isArabic: boolean;
}) {
  if (entries.length === 0) {
    return (
      <p className={styles.empty}>
        {isArabic
          ? "لا توجد حركات في محفظتك بعد — يمكنك استخدام الرصيد لدفع اشتراكات النادي ويلا ستارت ومتجر النادي."
          : "No wallet transactions yet — use balance for club memberships, Yalla Start, and the store."}
      </p>
    );
  }
  return (
    <ul className={styles.ledger}>
      {entries.map((entry) => (
        <li key={entry.id} className={styles.ledgerRow}>
          <div>
            <strong>{kindLabel(entry.kind, isArabic)}</strong>
            <span dir="ltr">{entry.date}</span>
          </div>
          <span className={styles.ledgerAmount} dir="ltr">
            {entry.amount}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** رأس البطاقة: الرصيد والمكافأة والشارة؛ فُصل ليبقى المكوّن ضمن حد طول الدالة. */
function WalletHead({
  wallet,
  isArabic,
}: {
  readonly wallet: MemberWalletSnapshot;
  readonly isArabic: boolean;
}) {
  return (
    <div className={styles.head}>
      <div>
        <span className={styles.kicker}>
          {isArabic ? "محفظة مسار الأبطال — رصيد مغلق النطاق" : "MASAR WALLET · CLOSED-LOOP"}
        </span>
        <strong className={styles.balance}>{wallet.totalFormatted}</strong>
        {wallet.bonusBalanceMinor > 0 ? (
          <span className={styles.bonus}>
            {isArabic ? `يشمل مكافأة: ${wallet.bonusFormatted}` : `Bonus: ${wallet.bonusFormatted}`}
          </span>
        ) : null}
      </div>
      <span className={styles.badge}>
        {isArabic ? "للنادي · يلا ستارت · المتجر" : "Club · Yalla Start · Store"}
      </span>
    </div>
  );
}

/**
 * بطاقة محفظة العميل مغلقة النطاق (Closed-Loop Store Credit) داخل /account:
 * تعرض الرصيد القابل للإنفاق، الشحن المباشر عبر بوابة الدفع، وسجل حركات دفتر الأستاذ.
 */
export function MemberWalletCard({
  wallet,
  isArabic,
}: {
  readonly wallet: MemberWalletSnapshot;
  readonly isArabic: boolean;
}) {
  const router = useRouter();
  const [selectedPreset, setSelectedPreset] = useState<number>(WALLET_TOPUP_PRESETS_MINOR[1]);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleTopup() {
    setNotice(null);
    startTransition(async () => {
      const res = await createWalletTopupAction(selectedPreset, isArabic);
      if (res.redirectUrl !== null) {
        window.location.assign(res.redirectUrl);
        return;
      }
      setNotice(res.message);
      if (res.ok) {
        router.refresh();
      }
    });
  }

  return (
    <section className={styles.card} aria-label={isArabic ? "محفظة مسار الأبطال" : "Masar Wallet"}>
      <WalletHead wallet={wallet} isArabic={isArabic} />
      {wallet.topupOpen ? (
        <WalletTopupControls
          selectedPreset={selectedPreset}
          isArabic={isArabic}
          pending={pending}
          onSelect={(minor) => {
            setSelectedPreset(minor);
            setNotice(null);
          }}
          onTopup={handleTopup}
        />
      ) : null}
      {notice === null ? null : (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      <WalletLedgerList entries={wallet.entries} isArabic={isArabic} />
    </section>
  );
}
