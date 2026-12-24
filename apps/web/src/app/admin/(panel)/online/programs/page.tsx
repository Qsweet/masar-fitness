import { hasPermission, nutritionTargetSpan, type NumericRange } from "@masar/domain";
import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/admin/ui/kit";
import type { Program } from "@/features/online/model";
import { getAdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { updateDigitalOfferContentAction } from "@/server/admin/actions/online";
import { requireStaff } from "@/server/admin/guard";
import { listAdminDigitalOffers, type AdminDigitalOfferRow } from "@/server/admin/online/queries";
import styles from "../online-admin.module.css";

export const metadata: Metadata = { title: "برامج يلا ستارت" };

const JSON_INDENT = 2;

const ACCESS_DAYS = { min: 7, max: 365 } as const;
const t = getAdminDictionary().onlineTargets;

function NumberField({
  name,
  label,
  range,
  value,
  canWrite,
  readOnly = false,
  formula,
}: {
  readonly name: string;
  readonly label: string;
  readonly range: NumericRange;
  readonly value: number | undefined;
  readonly canWrite: boolean;
  /** يُعرض ويُرسل كما هو ولا يُحرَّر. */
  readonly readOnly?: boolean;
  /** ما تعطيه المعادلة. وجوده يعني أن الحقل تجاوز اختياري. */
  readonly formula?: NumericRange;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        name={name}
        type="number"
        min={range.min}
        max={range.max}
        defaultValue={value}
        placeholder={formula ? t.empty : undefined}
        className={styles.input}
        disabled={!canWrite}
        readOnly={readOnly}
        required={!formula}
      />
      {formula && (
        <span className={styles.meta}>
          {t.formula
            .replace("{min}", formatNumber(formula.min))
            .replace("{max}", formatNumber(formula.max))}
        </span>
      )}
    </label>
  );
}

function OfferGoalFields({
  offer,
  canWrite,
  canChangeDays,
}: {
  readonly offer: AdminDigitalOfferRow;
  readonly canWrite: boolean;
  readonly canChangeDays: boolean;
}) {
  const { goals, targetOverride } = offer.program;
  const formula = nutritionTargetSpan();
  return (
    <>
      <div className={styles.fieldsRow}>
        <NumberField
          name="accessDays"
          label="مدة الوصول (أيام)"
          range={ACCESS_DAYS}
          value={offer.accessDays}
          canWrite={canWrite}
          readOnly={!canChangeDays}
        />
        <NumberField
          name="waterCups"
          label={t.water}
          range={formula.waterCups}
          value={targetOverride?.waterCups}
          canWrite={canWrite}
          formula={formula.waterCups}
        />
        <NumberField
          name="proteinGrams"
          label={t.protein}
          range={formula.proteinGrams}
          value={targetOverride?.proteinGrams}
          canWrite={canWrite}
          formula={formula.proteinGrams}
        />
      </div>
      <p className={styles.meta}>{t.hint}</p>
      {goals && (
        <p className={styles.meta} role="note">
          {t.legacy
            .replace("{water}", formatNumber(goals.waterCups))
            .replace("{protein}", formatNumber(goals.proteinGrams))}
        </p>
      )}
    </>
  );
}

/** المحتوى القابل للتحرير نصًّا، بلا أهداف التغذية: لها حقلاها. */
function editableJson(program: Program): string {
  return JSON.stringify(
    { ...program, goals: undefined, targetOverride: undefined },
    null,
    JSON_INDENT,
  );
}

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  not_found: "البرنامج غير موجود.",
  not_current:
    "لم تُحفظ المدة: هذه النسخة لم تعد المعروضة للبيع. افتح النسخة الحالية وعدّل المدة فيها.",
  publish_required: "تغيير مدة برنامج منشور يحتاج صلاحية النشر.",
};

/** ما الذي يحدث عند تغيير المدة؛ يُعرض قبل الحفظ لا بعده. */
function daysNote(isCurrent: boolean): string {
  return isCurrent
    ? "تغيير المدة ينشئ نسخة جديدة للمشترين الجدد. المشتركون الحاليون يبقون على مدتهم ومحتواهم."
    : "نسخة سابقة لا تُباع. مدتها ثابتة، وتعديل محتواها يصل إلى من اشترى بها.";
}

function OfferEditorCard({
  offer,
  canWrite,
  canPublish,
}: {
  readonly offer: AdminDigitalOfferRow;
  readonly canWrite: boolean;
  readonly canPublish: boolean;
}) {
  return (
    <article className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>{offer.productNameAr}</h2>
          <p className={styles.meta}>
            {formatNumber(offer.program.sessions.length)} جلسات ·{" "}
            {formatNumber(offer.program.meals.length)} وجبات ·{" "}
            {formatNumber(offer.enrollmentsCount)} مشترك ·{" "}
            {offer.isCurrent ? "النسخة الحالية" : "نسخة سابقة"}
          </p>
        </div>
        <span className={styles.badge} dir="ltr">
          {offer.productSlug}
        </span>
      </div>

      <form action={updateDigitalOfferContentAction} className={styles.stack}>
        <input type="hidden" name="versionId" value={offer.versionId} />
        <OfferGoalFields
          offer={offer}
          canWrite={canWrite}
          canChangeDays={offer.isCurrent && canPublish}
        />
        <p className={styles.meta}>{daysNote(offer.isCurrent)}</p>
        <label className={styles.field}>
          <span>بنية البرنامج الكاملة (الجلسات، البيوميكانيك، الوجبات، الشروط — JSON)</span>
          <textarea
            name="contentJson"
            dir="ltr"
            defaultValue={editableJson(offer.program)}
            className={styles.codeArea}
            disabled={!canWrite}
            required
          />
          <span className={styles.meta}>{t.jsonNote}</span>
        </label>
        {canWrite && (
          <div className={styles.actionsRow}>
            <button type="submit" className={styles.submitBtn}>
              حفظ ونشر التحديث فوراً
            </button>
          </div>
        )}
      </form>
    </article>
  );
}

export default async function AdminOnlineProgramsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { staff } = await requireStaff("catalog.read");
  const [offers, query] = await Promise.all([listAdminDigitalOffers(staff.clubId), searchParams]);
  const canWrite = hasPermission(staff.role, "catalog.write");
  const canPublish = hasPermission(staff.role, "catalog.publish");

  return (
    <>
      <PageHeader
        title="برامج يلا ستارت"
        description="كل تعديل يُحقق بـ Zod 4 ويُحفظ في PostgreSQL مع سجل تدقيق، وينعكس فوراً في تطبيق المشتركين."
      />
      {query.saved === "1" && (
        <p className={styles.notice} role="status">
          تم حفظ تحديث البرنامج ونشره بنجاح في منظومة يلا ستارت.
        </p>
      )}
      {query.saved === "version" && (
        <p className={styles.notice} role="status">
          فُتحت نسخة جديدة بالمدة الجديدة. المشتركون الحاليون على مدتهم السابقة.
        </p>
      )}
      {query.error !== undefined && (
        <p className={styles.error} role="alert">
          {ERROR_MESSAGES[query.error] ?? "تعذّر الحفظ — تأكد من صحة بنية JSON والحقول المطلوبة."}
        </p>
      )}
      {offers.length === 0 ? (
        <EmptyState
          icon="plans"
          title="لا توجد برامج رقمية بعد"
          description="أضف عرضاً رقمياً من نوع digital_program ليظهر هنا للتحرير."
        />
      ) : (
        <div className={styles.stack}>
          {offers.map((offer) => (
            <OfferEditorCard
              key={offer.versionId}
              offer={offer}
              canWrite={canWrite}
              canPublish={canPublish}
            />
          ))}
        </div>
      )}
    </>
  );
}
