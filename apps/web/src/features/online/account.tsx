import Link from "next/link";
import { PrintReceiptButton } from "@/components/checkout/print-receipt-button";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { signOut } from "@/server/online/auth-actions";
import { readEnrollmentInvoice } from "@/server/online/portal";
import { eraseProfile, updateReminder } from "@/server/online/portal-actions";
import { AccountAfterSales } from "./account-after-sales";
import { AccountProfileEditor } from "./account-profile-editor";
import styles from "./account-luxury.module.css";
import { Card } from "./frame";
import { SupportLink, type Portal } from "./member";
import { sanitizeProgramName } from "./online-display";

const MS_PER_DAY = 86_400_000;
const RENEW_URGENT_DAYS = 14;

function computeDaysRemaining(expiresAt: Date | null): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / MS_PER_DAY));
}

function VipMembershipCard({
  expiryText,
  daysRemaining,
  isFrozen,
  reference,
  invoiceText,
  renewHref,
}: {
  readonly expiryText: string;
  readonly daysRemaining: number | null;
  readonly isFrozen: boolean;
  readonly reference: string;
  readonly invoiceText: string;
  readonly renewHref: string;
}) {
  const renewSoon = daysRemaining !== null && daysRemaining <= RENEW_URGENT_DAYS;
  return (
    <Card title="بطاقة العضوية والفاتورة">
      <div id="invoice" className={styles.vipPass}>
        <div className={styles.vipTop}>
          <span className={styles.vipBrand}>YALLA START · VIP PASS</span>
          <span className={styles.vipLive}>
            {isFrozen
              ? "مجمّد مؤقتاً ⏸"
              : daysRemaining !== null
                ? `متبقي ${String(daysRemaining)} يوماً ✓`
                : "اشتراك نشط ✓"}
          </span>
        </div>
        <div className={styles.vipMetaRow}>
          <span>{expiryText ? `${t.expires} ${expiryText}` : "اشتراك نشط"}</span>
          <span dir="ltr" className={styles.vipRef}>
            {reference}
          </span>
        </div>
        <p className="mo-meta">{invoiceText}</p>
      </div>
      <div className={styles.actionRow}>
        <Link className="mo-primary" href={renewSoon ? renewHref : "/online/today"}>
          {renewSoon ? "تجديد وتمديد اشتراكك بضغطة ←" : "العودة إلى تمرين اليوم ←"}
        </Link>
        {!renewSoon && (
          <Link className="mo-secondary" href={renewHref}>
            تجديد وتمديد المدة
          </Link>
        )}
        <PrintReceiptButton label="حفظ الفاتورة PDF" />
        <SupportLink />
      </div>
    </Card>
  );
}

export async function Account({ portal, preview }: { portal: Portal; preview: boolean }) {
  const { enrollment } = portal;
  const invoice = await readEnrollmentInvoice(enrollment.orderId);
  const expiryText = enrollment.expiresAt
    ? new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
        dateStyle: "long",
        timeZone: "Asia/Riyadh",
      }).format(enrollment.expiresAt)
    : "";
  const invoiceText = preview
    ? t.invoiceDemo
    : invoice?.state === "received" && invoice.externalRef
      ? invoice.externalRef
      : t.invoicePending;

  const daysRemaining = computeDaysRemaining(enrollment.expiresAt);
  const renewHref = `/online?gender=${portal.meta.gender ?? "male"}#subscribe`;

  return (
    <>
      <header className="mo-heading">
        <h1>{t.account}</h1>
        <p>{sanitizeProgramName(enrollment.item.nameAr)}</p>
      </header>
      <div className="mo-grid">
        <VipMembershipCard
          expiryText={expiryText}
          daysRemaining={daysRemaining}
          isFrozen={portal.meta.freezeRequest?.status === "active"}
          reference={enrollment.order.reference}
          invoiceText={invoiceText}
          renewHref={renewHref}
        />
        <AccountAfterSales
          freeze={portal.meta.freezeRequest}
          feedback={portal.meta.npsFeedback}
          reference={enrollment.order.reference}
        />
        <Card title="تخصيص هويتك ووضعك الشخصي">
          <AccountProfileEditor meta={portal.meta} />
        </Card>
        <ReminderCard time={enrollment.reminderTime} />
        <Card title={t.survey}>
          <div className={styles.actionRow}>
            <Link className="mo-secondary" href="/online/survey">
              {t.edit}
            </Link>
            <form action={signOut}>
              <button className="mo-secondary">{t.signOut}</button>
            </form>
          </div>
          <details className="mo-terms">
            <summary>{t.deleteProfile}</summary>
            <p className="mo-meta">
              تنبيه: سيؤدي هذا الإجراء إلى حذف إجابات الاستبيان وسجل القياسات والتمارين والجاهزية
              والترطيب وطلبات المدرب نهائيًا ولا يمكن التراجع عنه.
            </p>
            <form className="mo-form" action={eraseProfile}>
              <label className="mo-tick">
                <input type="checkbox" name="confirm" value={t.deleteProfile} required />
                {t.deleteProfile}
              </label>
              <button className="mo-secondary">{t.deleteProfile}</button>
            </form>
          </details>
        </Card>
      </div>
    </>
  );
}

function ReminderCard({ time }: { time: string | null }) {
  return (
    <Card title={t.reminder}>
      <form className="mo-form" action={updateReminder}>
        <label>
          {t.reminder}
          <input type="time" name="time" defaultValue={time ?? undefined} />
        </label>
        <p>يُحفظ وقت التذكير المفضّل ضمن تفضيلاتك التدريبية داخل حساب يلا ستارت.</p>
        <div className="mo-actions">
          <button className="mo-primary">{t.save}</button>
          <button name="mode" value="off" className="mo-secondary">
            {t.off}
          </button>
        </div>
      </form>
    </Card>
  );
}
