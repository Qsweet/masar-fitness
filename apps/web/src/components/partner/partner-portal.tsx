"use client";

import { useState, type SyntheticEvent } from "react";
import styles from "./partner-portal.module.css";

interface RedemptionLogItem {
  readonly id: string;
  readonly code: string;
  readonly offerTitle: string;
  readonly billSar: number;
  readonly time: string;
}

const SAMPLE_BILL_1 = 145;
const SAMPLE_BILL_2 = 210;
const SAMPLE_BILL_3 = 24;
const INITIAL_GMV = 18_450;
const INITIAL_VISITS = 128;
const ACTIVE_OFFERS = 3;
const MIN_CODE_LEN = 4;

const INITIAL_REDEMPTIONS: readonly RedemptionLogItem[] = [
  {
    id: "r1",
    code: "MASAR-MEAL-25",
    offerTitle: "خصم 25% على باقة الوجبات",
    billSar: SAMPLE_BILL_1,
    time: "اليوم 12:10 م",
  },
  {
    id: "r2",
    code: "MASAR-MEAL-25",
    offerTitle: "خصم 25% على باقة الوجبات",
    billSar: SAMPLE_BILL_2,
    time: "اليوم 11:25 ص",
  },
  {
    id: "r3",
    code: "MASAR-BREW-FREE",
    offerTitle: "قهوة مختصة مجانية VIP",
    billSar: SAMPLE_BILL_3,
    time: "أمس 08:40 م",
  },
];

function KpiRow({
  visits,
  gmvSar,
  isArabic,
}: {
  readonly visits: number;
  readonly gmvSar: number;
  readonly isArabic: boolean;
}) {
  const avg = visits > 0 ? Math.round(gmvSar / visits) : 0;
  const currency = isArabic ? "ر.س" : "SAR";
  return (
    <dl className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "إجمالي مبيعات أعضاء مسار (GMV)" : "Total Member GMV"}</dt>
        <dd>{`${gmvSar.toLocaleString("en-US")} ${currency}`}</dd>
      </div>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "الزيارات والاستفادات المؤكدة" : "Verified Redemptions"}</dt>
        <dd>{String(visits)}</dd>
      </div>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "متوسط قيمة الفاتورة" : "Average Order Value"}</dt>
        <dd>{`${String(avg)} ${currency}`}</dd>
      </div>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "العروض النشطة المعتمدة" : "Active Approved Offers"}</dt>
        <dd>{String(ACTIVE_OFFERS)}</dd>
      </div>
    </dl>
  );
}

function CashierFields({
  code,
  bill,
  isArabic,
  onCode,
  onBill,
}: {
  readonly code: string;
  readonly bill: string;
  readonly isArabic: boolean;
  readonly onCode: (v: string) => void;
  readonly onBill: (v: string) => void;
}) {
  return (
    <div className={styles.fields}>
      <label className={styles.field}>
        <span>{isArabic ? "رمز القسيمة / QR" : "Voucher / QR Code"}</span>
        <input
          type="text"
          dir="ltr"
          placeholder="MASAR-MEAL-25"
          value={code}
          onChange={(e) => {
            onCode(e.target.value);
          }}
          className={styles.input}
          required
        />
      </label>
      <label className={styles.field}>
        <span>{isArabic ? "قيمة الفاتورة (ر.س)" : "Bill Amount (SAR)"}</span>
        <input
          type="number"
          dir="ltr"
          min={0}
          step={1}
          value={bill}
          onChange={(e) => {
            onBill(e.target.value);
          }}
          className={styles.input}
          required
        />
      </label>
    </div>
  );
}

function CashierForm({
  isArabic,
  onVerified,
}: {
  readonly isArabic: boolean;
  readonly onVerified: (code: string, billSar: number) => void;
}) {
  const [code, setCode] = useState("");
  const [bill, setBill] = useState("120");
  const [status, setStatus] = useState<string | null>(null);

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = code.trim().toUpperCase();
    const amount = Number(bill);
    if (trimmed.length < MIN_CODE_LEN || !Number.isFinite(amount) || amount < 0) {
      setStatus(
        isArabic
          ? "أدخل رمز قسيمة صالحًا وقيمة فاتورة صحيحة."
          : "Enter a valid voucher code and bill amount.",
      );
      return;
    }
    const rounded = Math.round(amount);
    onVerified(trimmed, rounded);
    setCode("");
    setStatus(
      isArabic
        ? `تم تأكيد القسيمة ${trimmed} بنجاح وإضافة ${String(rounded)} ر.س إلى إجمالي مبيعاتك.`
        : `Voucher ${trimmed} verified and ${String(rounded)} SAR logged to your GMV.`,
    );
  }

  return (
    <form className={styles.panel} onSubmit={handleSubmit}>
      <h3 className={styles.panelTitle}>
        {isArabic ? "التحقق من قسيمة العميل (شاشة الكاشير)" : "Cashier Voucher Verification"}
      </h3>
      <p className={styles.panelLead}>
        {isArabic
          ? "امسح رمز QR من جوال عضو مسار أو أدخل رمز القسيمة وسجّل قيمة الفاتورة لتحديث مبيعاتك."
          : "Scan or enter the member QR voucher code and record the bill total."}
      </p>
      <CashierFields
        code={code}
        bill={bill}
        isArabic={isArabic}
        onCode={setCode}
        onBill={setBill}
      />
      <button type="submit" className={styles.submitBtn}>
        {isArabic ? "تأكيد الاستفادة وتسجيل المبيعة" : "Verify & Log Sale"}
      </button>
      {status === null ? null : (
        <p className={styles.statusMsg} role="status">
          {status}
        </p>
      )}
    </form>
  );
}

/**
 * بوابة الشركاء (`/partner`): تمكّن صاحب المطعم أو المتجر من التحقق من قسائم QR للأعضاء
 * وتسجيل قيمة الفاتورة ومتابعة إجمالي مبيعاته من أعضاء مسار الأبطال وعَزْم لحظة بلحظة.
 */
export function PartnerPortal({ isArabic }: { readonly isArabic: boolean }) {
  const [logs, setLogs] = useState<readonly RedemptionLogItem[]>(INITIAL_REDEMPTIONS);
  const [visits, setVisits] = useState(INITIAL_VISITS);
  const [gmv, setGmv] = useState(INITIAL_GMV);

  function recordSale(verifiedCode: string, billSar: number): void {
    const entry: RedemptionLogItem = {
      id: `r-${String(Date.now())}`,
      code: verifiedCode,
      offerTitle: isArabic ? "استفادة مؤكدة عبر الكاشير" : "Cashier Verified Redemption",
      billSar,
      time: isArabic ? "الآن" : "Just now",
    };
    setLogs((prev) => [entry, ...prev]);
    setVisits((prev) => prev + 1);
    setGmv((prev) => prev + billSar);
  }

  return (
    <div className={styles.wrap}>
      <KpiRow visits={visits} gmvSar={gmv} isArabic={isArabic} />
      <div className={styles.grid}>
        <CashierForm isArabic={isArabic} onVerified={recordSale} />
        <section className={styles.panel}>
          <h3 className={styles.panelTitle}>
            {isArabic ? "آخر مبيعات واستفادات أعضاء مسار" : "Recent Member Redemptions"}
          </h3>
          <ul className={styles.logList}>
            {logs.map((item) => (
              <li key={item.id} className={styles.logRow}>
                <div>
                  <strong>{item.offerTitle}</strong>
                  <span dir="ltr">
                    {item.code} · {item.time}
                  </span>
                </div>
                <span className={styles.logAmount} dir="ltr">
                  {`${String(item.billSar)} ${isArabic ? "ر.س" : "SAR"}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
