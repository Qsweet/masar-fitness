import { daysText } from "@/i18n/dictionaries/online-days-ar";
import { digitalFreezeState, effectiveDigitalExpiry } from "@masar/domain";
import Link from "next/link";
import type { ReactNode } from "react";
import { PrintReceiptButton } from "@/components/checkout/print-receipt-button";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { freezeText } from "@/i18n/dictionaries/online-freeze-ar";
import { periodText } from "@/i18n/dictionaries/online-period-ar";
import { openOtherEnrollment, signOut } from "@/server/online/auth-actions";
import { otherEnrollments, type OtherEnrollment } from "@/server/online/email-proof";
import { readEnrollmentInvoice } from "@/server/online/portal";
import { eraseProfile, updateReminder } from "@/server/online/portal-actions";
import { memberContractOrderIds } from "@/server/online/signed-contracts";
import { AccountAfterSales } from "./account-after-sales";
import { AccountProfileEditor } from "./account-profile-editor";
import styles from "./account-luxury.module.css";
import { Card } from "./frame";
import { ClearLocalHealthForm } from "./local-health-data";
import type { Portal } from "./member";
import { MemberForm } from "./member-form";
import { longDate, sanitizeProgramName } from "./online-display";
import { SignedContractLink } from "./signed-contract";
import { SupportLink } from "./support-link";

const MS_PER_DAY = 86_400_000;

function computeDaysRemaining(expiresAt: Date | null, now: Date): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / MS_PER_DAY));
}

/** أثناء التجميد يبقى المتبقي ثابتًا: النهاية الفعلية تتأخر بقدر ما ينقضي منه. */
function passStatus(daysRemaining: number | null, isFrozen: boolean): string {
  const remaining = daysRemaining === null ? "" : `متبقي ${daysText(daysRemaining)}`;
  if (isFrozen) return `${freezeText.passFrozen} ${remaining}`;
  return remaining === "" ? "اشتراك نشط ✓" : `${remaining} ✓`;
}

function VipMembershipCard({
  expiryText,
  daysRemaining,
  isFrozen,
  reference,
  invoiceText,
  renewal,
  contract,
}: {
  readonly expiryText: string;
  readonly daysRemaining: number | null;
  readonly isFrozen: boolean;
  readonly reference: string;
  readonly invoiceText: string;
  readonly renewal: ReactNode;
  readonly contract: ReactNode;
}) {
  return (
    <Card title="بطاقة العضوية والفاتورة">
      <div id="invoice" className={styles.vipPass}>
        <div className={styles.vipTop}>
          <span className={styles.vipBrand}>YALLA START · VIP PASS</span>
          <span className={styles.vipLive}>{passStatus(daysRemaining, isFrozen)}</span>
        </div>
        <div className={styles.vipMetaRow}>
          <span>
            {isFrozen
              ? freezeText.passExpiry
              : expiryText
                ? `${t.expires} ${expiryText}`
                : "اشتراك نشط"}
          </span>
          <span dir="ltr" className={styles.vipRef}>
            {reference}
          </span>
        </div>
        <p className="mo-meta">{invoiceText}</p>
      </div>
      {renewal}
      <div className={styles.actionRow}>
        {!isFrozen && (
          <Link className="mo-primary" href="/online/today">
            العودة إلى تمرين اليوم ←
          </Link>
        )}
        <PrintReceiptButton label="حفظ الفاتورة PDF" />
        {contract}
        <SupportLink />
      </div>
    </Card>
  );
}

/** التجديد لمن أثبت بريده: مدته تُضاف إلى هذا الحساب. وغيره يفتح رابط بريده مرة واحدة أولًا (القرار 180). */
function RenewalAction({ proven, gender }: { proven: boolean; gender: string }) {
  return (
    <div className="mo-form">
      <p className="mo-meta">{proven ? periodText.whileActive : periodText.prove}</p>
      <Link
        className="mo-secondary"
        href={proven ? `/online?gender=${gender}#subscribe` : "/online/sign-in"}
      >
        {proven ? periodText.renew : periodText.proveLink}
      </Link>
    </div>
  );
}

/** ما تعرضه صفحة النسخة لهذه الجلسة، لا طلبات الحساب كلها. */
async function AccountContract({ enrollment }: Pick<Portal, "enrollment">) {
  return <SignedContractLink orderIds={await memberContractOrderIds(enrollment)} />;
}

export async function Account({ portal, preview }: { portal: Portal; preview: boolean }) {
  const { enrollment } = portal;
  const [invoice, others] = await Promise.all([
    readEnrollmentInvoice(enrollment.programOrderId),
    otherEnrollments(enrollment),
  ]);
  const now = new Date();
  const isFrozen = digitalFreezeState(enrollment.freeze, now) === "active";
  const expiresAt =
    enrollment.expiresAt && effectiveDigitalExpiry(enrollment.expiresAt, enrollment.freeze, now);
  const expiryText = expiresAt ? longDate(expiresAt) : "";
  const invoiceText = preview
    ? t.invoiceDemo
    : invoice?.state === "received" && invoice.externalRef
      ? invoice.externalRef
      : t.invoicePending;

  const daysRemaining = computeDaysRemaining(expiresAt, now);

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
          isFrozen={isFrozen}
          reference={enrollment.order.reference}
          invoiceText={invoiceText}
          contract={<AccountContract enrollment={enrollment} />}
          renewal={
            <RenewalAction
              proven={enrollment.sessionByEmail}
              gender={portal.meta.gender ?? "male"}
            />
          }
        />
        {[true, false].map((addable) => {
          const listed = others.filter((other) => other.addable === addable);
          return (
            listed.length > 0 && <OtherEnrollmentsCard key={String(addable)} others={listed} />
          );
        })}
        <AccountAfterSales
          freeze={enrollment.freeze}
          legacyFreeze={portal.meta.freezeRequest}
          now={now}
          feedback={portal.meta.npsFeedback}
        />
        <Card title="تخصيص هويتك ووضعك الشخصي">
          <AccountProfileEditor meta={portal.meta} />
        </Card>
        <ReminderCard time={enrollment.reminderTime} />
        <SurveyCard />
      </div>
    </>
  );
}

/** شراء ينتظر الربط تُضاف مدته من هنا. واشتراك سبق التجديد المتصل يبقى مستقلًا، ومن هنا يصل صاحبه إليه. */
function OtherEnrollmentsCard({ others }: { readonly others: readonly OtherEnrollment[] }) {
  const addable = others.some((other) => other.addable);
  return (
    <Card title={addable ? periodText.addTitle : periodText.otherTitle}>
      <p className="mo-meta">{addable ? periodText.addNote : periodText.otherNote}</p>
      {others.map((other) => (
        <ClearLocalHealthForm key={other.orderId} className="mo-form" action={openOtherEnrollment}>
          <input type="hidden" name="order" value={other.orderId} />
          <p>
            <span dir="ltr">{other.reference}</span>
            {other.expiresAt && !other.addable && ` · ${t.expires} ${longDate(other.expiresAt)}`}
          </p>
          <button className="mo-secondary">
            {other.addable ? periodText.addNow : periodText.otherOpen}
          </button>
        </ClearLocalHealthForm>
      ))}
    </Card>
  );
}

function SurveyCard() {
  return (
    <Card title={t.survey}>
      <div className={styles.actionRow}>
        <Link className="mo-secondary" href="/online/survey">
          {t.edit}
        </Link>
        <ClearLocalHealthForm action={signOut}>
          <button className="mo-secondary">{t.signOut}</button>
        </ClearLocalHealthForm>
      </div>
      <details className="mo-terms">
        <summary>{t.deleteProfile}</summary>
        <p className="mo-meta">
          تنبيه: سيؤدي هذا الإجراء إلى حذف إجابات الاستبيان وسجل القياسات والتمارين والجاهزية
          والترطيب وطلبات المدرب نهائيًا ولا يمكن التراجع عنه.
        </p>
        <ClearLocalHealthForm className="mo-form" action={eraseProfile}>
          <label className="mo-tick">
            <input type="checkbox" name="confirm" value={t.deleteProfile} required />
            {t.deleteProfile}
          </label>
          <button className="mo-secondary">{t.deleteProfile}</button>
        </ClearLocalHealthForm>
      </details>
    </Card>
  );
}

function ReminderCard({ time }: { time: string | null }) {
  return (
    <Card title={t.reminder}>
      <MemberForm className="mo-form" action={updateReminder}>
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
      </MemberForm>
    </Card>
  );
}
