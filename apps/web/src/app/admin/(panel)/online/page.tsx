import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { ButtonLink, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { readAdminOnlineOverview } from "@/server/admin/online/queries";
import styles from "./online-admin.module.css";

export const metadata: Metadata = { title: "لوحة يلا ستارت الرقمي" };

/** بطاقتا البيانات الصحية: لمن يملك `health.read` وحده، كالصفحتين نفسيهما. */
function HealthCards() {
  return (
    <>
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>صندوق تذاكر المدرب</h2>
        <p className={styles.meta}>
          قراءة أسئلة المشتركين الواردة من التطبيق والرد عليها مباشرة مع سجل تدقيق كامل.
        </p>
        <ButtonLink href={ADMIN_ROUTES.onlineCases} variant="secondary">
          فتح التذاكر
        </ButtonLink>
      </div>
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>مراجعة مسوحات القوام والأداء</h2>
        <p className={styles.meta}>
          مراجعة لقطات تقييم الجسم (33 نقطة) وتحليل التمارين 3D وإرسال توجيه المدرب المعتمد مباشرة
          لحساب المشترك.
        </p>
        <ButtonLink href={ADMIN_ROUTES.onlineScans} variant="secondary">
          فتح لوحة المسوحات
        </ButtonLink>
      </div>
    </>
  );
}

function OnlineQuickCards({ canReadHealth }: { readonly canReadHealth: boolean }) {
  return (
    <div className={styles.kpiGrid}>
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>محرر صفحة يلا ستارت (Full Dynamic CMS)</h2>
        <p className={styles.meta}>
          تحكّم كامل بنصوص، صور، مزايا الباقات الـ 3، الأسئلة الشائعة، وإعدادات SEO/GEO لنطاق
          yallastart.co لحظياً.
        </p>
        <ButtonLink href={ADMIN_ROUTES.onlineContent} variant="primary">
          فتح المحرر الديناميكي
        </ButtonLink>
      </div>
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>برامج يلا ستارت والبيوميكانيك</h2>
        <p className={styles.meta}>
          تعديل الجلسات، الوجبات، العضلات المستهدفة، وأهداف الماء والبروتين لكل برنامج.
        </p>
        <ButtonLink href={ADMIN_ROUTES.onlinePrograms} variant="secondary">
          فتح محرر البرامج
        </ButtonLink>
      </div>
      {canReadHealth ? <HealthCards /> : null}
      <div className={styles.card}>
        <h2 className={styles.cardTitle}>مشتركو يلا ستارت</h2>
        <p className={styles.meta}>
          متابعة حالة التفعيل، الاستبيان، الجلسات المكتملة، وتواريخ الانتهاء.
        </p>
        <ButtonLink href={ADMIN_ROUTES.onlineEnrollments} variant="secondary">
          عرض المشتركين
        </ButtonLink>
      </div>
    </div>
  );
}

export default async function AdminOnlineOverviewPage() {
  const { staff } = await requireStaff("catalog.read");
  const overview = await readAdminOnlineOverview(staff.clubId);

  return (
    <>
      <PageHeader
        title="منظومة يلا ستارت — Yalla Start"
        description="إدارة المحتوى الديناميكي، البرامج التدريبية والغذائية، تذاكر المدرب، ومتابعة المشتركين لحظياً."
      >
        <ButtonLink href={ADMIN_ROUTES.onlineContent} variant="primary">
          محرر المحتوى (CMS)
        </ButtonLink>
        <ButtonLink href={ADMIN_ROUTES.onlinePrograms} variant="secondary">
          إدارة البرامج
        </ButtonLink>
      </PageHeader>

      <section className={styles.kpiGrid} aria-label="مؤشرات يلا ستارت">
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>البرامج الرقمية المنشورة</span>
          <strong className={styles.kpiVal}>{formatNumber(overview.offersCount)}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>المشتركون المفعّلون</span>
          <strong className={styles.kpiVal}>{formatNumber(overview.activeEnrollments)}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>تذاكر المدرب المفتوحة</span>
          <strong className={styles.kpiVal}>{formatNumber(overview.openCases)}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>إجمالي الجولات المسجّلة</span>
          <strong className={styles.kpiVal}>{formatNumber(overview.totalSetsLogged)}</strong>
        </div>
      </section>

      <OnlineQuickCards canReadHealth={hasPermission(staff.role, "health.read")} />
    </>
  );
}
