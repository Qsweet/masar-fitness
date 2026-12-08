import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { signOut } from "@/server/online/auth-actions";
import { getDb } from "@/server/db";
import { readMeasurements } from "@/server/online/portal";
import { eraseProfile, recordWeight, updateReminder } from "@/server/online/portal-actions";
import { AccountProfileEditor } from "./account-profile-editor";
import styles from "./account-luxury.module.css";
import { Card } from "./frame";
import { SupportLink, type Portal } from "./member";
import { MEASURE_RANGE } from "./model";
import { WeightTrendChart } from "./weight-chart";

export async function Progress({ portal }: { portal: Portal }) {
  const rows = await readMeasurements(portal.enrollment.orderId);
  const first = rows[0]?.kg;
  const recent = rows.at(-1)?.kg;
  const change =
    first === undefined || recent === undefined || rows.length < 2 ? null : recent - first;
  return (
    <>
      <header className="mo-heading">
        <h1>{t.week}</h1>
        <p>
          {t.completed}{" "}
          <b dir="ltr">
            {portal.activity.filter((item) => item.completedAt).length} /{" "}
            {portal.program.sessions.length}
          </b>
        </p>
      </header>
      <WeightTrendChart points={rows} />
      <div className="mo-grid">
        <Card title={t.history}>
          {rows.length > 0 ? (
            <>
              {change !== null && (
                <p>
                  {t.trend}{" "}
                  <strong dir="ltr">
                    {new Intl.NumberFormat("en", {
                      maximumFractionDigits: 2,
                      signDisplay: "always",
                    }).format(change)}{" "}
                    kg
                  </strong>
                </p>
              )}
              <ol className="mo-list">
                {rows.map(({ day, kg }) => (
                  <li key={day}>
                    <time dir="ltr">{day}</time>
                    <strong dir="ltr">{kg} kg</strong>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p>{t.emptyHistory}</p>
          )}
        </Card>
        <WeightForm hasHistory={rows.length > 0} />
      </div>
    </>
  );
}

function displayProductName(raw: string): string {
  return /عَ?زْ?م/u.test(raw) ? "يلا ستارت — Yalla Start" : raw;
}

function VipMembershipCard({
  expiryText,
  reference,
  invoiceText,
}: {
  readonly expiryText: string;
  readonly reference: string;
  readonly invoiceText: string;
}) {
  return (
    <Card title="بطاقة العضوية والفاتورة">
      <div className={styles.vipPass}>
        <div className={styles.vipTop}>
          <span className={styles.vipBrand}>YALLA START · VIP PASS</span>
          <span className={styles.vipLive}>اشتراك نشط ✓</span>
        </div>
        <div className={styles.vipMetaRow}>
          <span>{t.expires} {expiryText}</span>
          <span dir="ltr" className={styles.vipRef}>{reference}</span>
        </div>
        <p className="mo-meta">{invoiceText}</p>
      </div>
      <div className={styles.actionRow}>
        <Link className="mo-primary" href="/online#subscribe">تجديد أو ترقية الاشتراك ←</Link>
        <SupportLink />
      </div>
    </Card>
  );
}

export async function Account({ portal, preview }: { portal: Portal; preview: boolean }) {
  const { enrollment } = portal;
  const invoice = await getDb().digitalDelivery.findUnique({
    where: { orderId_target: { orderId: enrollment.orderId, target: "daftra" } },
    select: { externalRef: true, state: true },
  });
  const expiryText = enrollment.expiresAt
    ? new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { dateStyle: "long", timeZone: "Asia/Riyadh" }).format(enrollment.expiresAt)
    : "";
  const invoiceText = preview
    ? t.invoiceDemo
    : invoice?.state === "received" && invoice.externalRef
      ? invoice.externalRef
      : t.invoicePending;

  return (
    <>
      <header className="mo-heading">
        <h1>{t.account}</h1>
        <p>{displayProductName(enrollment.item.nameAr)}</p>
      </header>
      <div className="mo-grid">
        <Card title="تخصيص هويتك ووضعك الشخصي">
          <AccountProfileEditor meta={portal.meta} />
        </Card>
        <VipMembershipCard expiryText={expiryText} reference={enrollment.order.reference} invoiceText={invoiceText} />
        <ReminderCard time={enrollment.reminderTime} />
        <Card title={t.survey}>
          <div className={styles.actionRow}>
            <Link className="mo-secondary" href="/online/survey">{t.edit}</Link>
            <form action={signOut}>
              <button className="mo-secondary">{t.signOut}</button>
            </form>
          </div>
          <details className="mo-terms">
            <summary>{t.deleteProfile}</summary>
            <p className="mo-meta">
              تنبيه: سيؤدي هذا الإجراء إلى حذف إجابات الاستبيان وسجل القياسات والتمارين والجاهزية والترطيب وطلبات المدرب نهائيًا ولا يمكن التراجع عنه.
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

function WeightForm({ hasHistory }: { readonly hasHistory: boolean }) {
  return (
    <Card title={t.record}>
      <form className="mo-form" action={recordWeight}>
        <label>
          {t.weight}
          <input
            type="text"
            inputMode="decimal"
            dir="ltr"
            name="weight"
            placeholder={`${String(MEASURE_RANGE.minKg)} – ${String(MEASURE_RANGE.maxKg)}`}
            required
          />
        </label>
        {hasHistory ? (
          <input type="hidden" name="consent" value="yes" />
        ) : (
          <label className="mo-tick">
            <input type="checkbox" name="consent" value="yes" required />
            {t.weightConsent}
          </label>
        )}
        <button className="mo-primary">{t.save}</button>
      </form>
    </Card>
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
