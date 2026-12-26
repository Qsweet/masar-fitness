"use client";

import { joinMoney, RIYAL_SIGN } from "@/i18n/format";
import { useState, useTransition, type SyntheticEvent } from "react";
import {
  verifyPartnerVoucherAction,
  type PartnerPortalLiveData,
  type PartnerPortalLogView,
} from "@/server/partner/actions";
import { PartnerAuthBar } from "./partner-auth-bar";
import styles from "./partner-portal.module.css";

const SAMPLE_BILL_1 = 145;
const SAMPLE_BILL_2 = 210;
const SAMPLE_BILL_3 = 24;
const INITIAL_GMV = 18_450;
const INITIAL_VISITS = 128;
const ACTIVE_OFFERS = 3;
const MIN_CODE_LEN = 4;

const INITIAL_REDEMPTIONS: readonly PartnerPortalLogView[] = [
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
  activeOffers,
  isArabic,
}: {
  readonly visits: number;
  readonly gmvSar: number;
  readonly activeOffers: number;
  readonly isArabic: boolean;
}) {
  const avg = visits > 0 ? Math.round(gmvSar / visits) : 0;
  const sar = (amount: string) => joinMoney({ amount, unit: RIYAL_SIGN }, isArabic ? "ar" : "en");
  return (
    <dl className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "إجمالي مبيعات أعضاء مسار (GMV)" : "Total Member GMV"}</dt>
        <dd>{sar(gmvSar.toLocaleString("en-US"))}</dd>
      </div>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "الزيارات والاستفادات المؤكدة" : "Verified Redemptions"}</dt>
        <dd>{String(visits)}</dd>
      </div>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "متوسط قيمة الفاتورة" : "Average Order Value"}</dt>
        <dd>{sar(String(avg))}</dd>
      </div>
      <div className={styles.kpiCard}>
        <dt>{isArabic ? "العروض النشطة المعتمدة" : "Active Approved Offers"}</dt>
        <dd>{String(activeOffers)}</dd>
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
        <span>{isArabic ? `قيمة الفاتورة (${RIYAL_SIGN})` : `Bill Amount (${RIYAL_SIGN})`}</span>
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

function cashierButtonLabel(pending: boolean, isArabic: boolean): string {
  if (pending) return isArabic ? "جارٍ التحقق..." : "Verifying...";
  return isArabic ? "تأكيد الاستفادة وتسجيل المبيعة" : "Verify & Log Sale";
}

/** عنوان شاشة الكاشير وتمهيدها؛ فُصلا ليبقى النموذج ضمن حد طول الدالة. */
function CashierIntro({ isArabic }: { readonly isArabic: boolean }) {
  return (
    <>
      <h3 className={styles.panelTitle}>
        {isArabic ? "التحقق من قسيمة العميل (شاشة الكاشير)" : "Cashier Voucher Verification"}
      </h3>
      <p className={styles.panelLead}>
        {isArabic
          ? "امسح رمز QR من جوال عضو مسار أو أدخل رمز القسيمة وسجّل قيمة الفاتورة لتحديث مبيعاتك."
          : "Scan or enter the member QR voucher code and record the bill total."}
      </p>
    </>
  );
}

function CashierForm({
  isArabic,
  onVerified,
}: {
  readonly isArabic: boolean;
  readonly onVerified: (code: string, billSar: number, offerTitle: string) => void;
}) {
  const [code, setCode] = useState("");
  const [bill, setBill] = useState("120");
  const [status, setStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = code.trim();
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
    startTransition(async () => {
      const outcome = await verifyPartnerVoucherAction(trimmed, rounded, isArabic);
      setStatus(outcome.message);
      if (outcome.ok) {
        onVerified(trimmed, rounded, outcome.offerTitle);
        setCode("");
      }
    });
  }

  return (
    <form className={styles.panel} onSubmit={handleSubmit}>
      <CashierIntro isArabic={isArabic} />
      <CashierFields
        code={code}
        bill={bill}
        isArabic={isArabic}
        onCode={setCode}
        onBill={setBill}
      />
      <button type="submit" disabled={pending} className={styles.submitBtn}>
        {cashierButtonLabel(pending, isArabic)}
      </button>
      {status === null ? null : (
        <p className={styles.statusMsg} role="status">
          {status}
        </p>
      )}
    </form>
  );
}

function RedemptionsList({
  logs,
  isArabic,
}: {
  readonly logs: readonly PartnerPortalLogView[];
  readonly isArabic: boolean;
}) {
  return (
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
              {joinMoney({ amount: String(item.billSar), unit: RIYAL_SIGN }, "en")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PREVIEW_PORTAL_DATA: PartnerPortalLiveData = {
  partnerName: "",
  partnerSlug: "",
  visits: INITIAL_VISITS,
  gmvSar: INITIAL_GMV,
  activeOffers: ACTIVE_OFFERS,
  logs: INITIAL_REDEMPTIONS,
};

/**
 * بوابة الشركاء (`/partner`): تمكّن صاحب المطعم أو المتجر من التحقق من قسائم QR للأعضاء
 * وتسجيل قيمة الفاتورة ومتابعة إجمالي مبيعاته من أعضاء مسار الأبطال ويلا ستارت لحظة بلحظة.
 */
export function PartnerPortal({
  isArabic,
  initialLiveData,
  isProduction,
}: {
  readonly isArabic: boolean;
  readonly initialLiveData: PartnerPortalLiveData | null;
  readonly isProduction: boolean;
}) {
  const [live, setLive] = useState<PartnerPortalLiveData | null>(initialLiveData);
  const [preview, setPreview] = useState<PartnerPortalLiveData>(PREVIEW_PORTAL_DATA);
  const current = live ?? (isProduction ? null : preview);

  function recordSale(verifiedCode: string, billSar: number, offerTitle: string): void {
    const entry: PartnerPortalLogView = {
      id: `r-${String(Date.now())}`,
      code: verifiedCode,
      offerTitle,
      billSar,
      time: isArabic ? "الآن" : "Just now",
    };
    const update = (prev: PartnerPortalLiveData): PartnerPortalLiveData => ({
      ...prev,
      logs: [entry, ...prev.logs],
      visits: prev.visits + 1,
      gmvSar: prev.gmvSar + billSar,
    });
    if (live !== null) {
      setLive(update(live));
    } else {
      setPreview(update);
    }
  }

  return (
    <div className={styles.wrap}>
      <PartnerAuthBar
        isArabic={isArabic}
        livePartnerName={live?.partnerName ?? null}
        onSignedIn={setLive}
        onSignedOut={() => {
          setLive(null);
        }}
      />
      {current === null ? null : (
        <>
          <KpiRow
            visits={current.visits}
            gmvSar={current.gmvSar}
            activeOffers={current.activeOffers}
            isArabic={isArabic}
          />
          <div className={styles.grid}>
            <CashierForm isArabic={isArabic} onVerified={recordSale} />
            <RedemptionsList logs={current.logs} isArabic={isArabic} />
          </div>
        </>
      )}
    </div>
  );
}
