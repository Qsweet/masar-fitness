import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { formatNumber } from "@/i18n/format";
import { updateDigitalOfferContentAction } from "@/server/admin/actions/online";
import { requireStaff } from "@/server/admin/guard";
import { listAdminDigitalOffers, type AdminDigitalOfferRow } from "@/server/admin/online/queries";
import styles from "../online-admin.module.css";

export const metadata: Metadata = { title: "برامج عَزْم الرقمية" };

const DEFAULT_WATER = 8;
const DEFAULT_PROTEIN = 140;
const JSON_INDENT = 2;

function OfferGoalFields({
  accessDays,
  water,
  protein,
  canWrite,
}: {
  readonly accessDays: number;
  readonly water: number;
  readonly protein: number;
  readonly canWrite: boolean;
}) {
  return (
    <div className={styles.fieldsRow}>
      <label className={styles.field}>
        <span>مدة الوصول (أيام)</span>
        <input
          name="accessDays"
          type="number"
          min={7}
          max={365}
          defaultValue={accessDays}
          className={styles.input}
          disabled={!canWrite}
          required
        />
      </label>
      <label className={styles.field}>
        <span>هدف أكواب الماء اليومي</span>
        <input
          name="waterCups"
          type="number"
          min={4}
          max={24}
          defaultValue={water}
          className={styles.input}
          disabled={!canWrite}
          required
        />
      </label>
      <label className={styles.field}>
        <span>هدف البروتين اليومي (جم)</span>
        <input
          name="proteinGrams"
          type="number"
          min={40}
          max={350}
          defaultValue={protein}
          className={styles.input}
          disabled={!canWrite}
          required
        />
      </label>
    </div>
  );
}

function OfferEditorCard({
  offer,
  canWrite,
}: {
  readonly offer: AdminDigitalOfferRow;
  readonly canWrite: boolean;
}) {
  const water = offer.program.goals?.waterCups ?? DEFAULT_WATER;
  const protein = offer.program.goals?.proteinGrams ?? DEFAULT_PROTEIN;
  return (
    <article className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>{offer.productNameAr}</h2>
          <p className={styles.meta}>
            {formatNumber(offer.program.sessions.length)} جلسات ·{" "}
            {formatNumber(offer.program.meals.length)} وجبات ·{" "}
            {formatNumber(offer.enrollmentsCount)} مشترك
          </p>
        </div>
        <span className={styles.badge} dir="ltr">
          {offer.productSlug}
        </span>
      </div>

      <form action={updateDigitalOfferContentAction} className={styles.stack}>
        <input type="hidden" name="versionId" value={offer.versionId} />
        <OfferGoalFields
          accessDays={offer.accessDays}
          water={water}
          protein={protein}
          canWrite={canWrite}
        />
        <label className={styles.field}>
          <span>بنية البرنامج الكاملة (الجلسات، البيوميكانيك، الوجبات، الشروط — JSON)</span>
          <textarea
            name="contentJson"
            dir="ltr"
            defaultValue={JSON.stringify(offer.program, null, JSON_INDENT)}
            className={styles.codeArea}
            disabled={!canWrite}
            required
          />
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

  return (
    <>
      <PageHeader
        title="برامج عَزْم الرقمية"
        description="كل تعديل يُحقق بـ Zod 4 ويُحفظ في PostgreSQL مع سجل تدقيق، وينعكس فوراً في تطبيق المشتركين."
      />
      {query.saved === "1" && (
        <p className={styles.notice} role="status">
          تم حفظ تحديث البرنامج ونشره بنجاح في منظومة عَزْم.
        </p>
      )}
      {query.error !== undefined && (
        <p className={styles.error} role="alert">
          تعذّر الحفظ — تأكد من صحة بنية JSON والحقول المطلوبة.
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
            <OfferEditorCard key={offer.versionId} offer={offer} canWrite={canWrite} />
          ))}
        </div>
      )}
    </>
  );
}
