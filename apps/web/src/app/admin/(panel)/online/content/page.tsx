import type { Metadata } from "next";
import { ButtonLink, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { resetYallaCmsAction, saveYallaCmsAction } from "@/server/admin/actions/online-cms";
import { requireStaff } from "@/server/admin/guard";
import { readYallaCms } from "@/server/online/cms";
import { yallaHomeUrl } from "@/server/public-origin";
import {
  HeroCmsSection,
  PricingAndFaqCmsSection,
  SeoAndBottomCmsSection,
  WhyAndHowCmsSection,
} from "./cms-editor-sections";
import styles from "./cms-editor.module.css";

export const metadata: Metadata = { title: "محرر محتوى يلا ستارت (Full Dynamic CMS)" };

function NoticeBanner({ notice }: { readonly notice: string | undefined }) {
  if (notice === "saved") {
    return (
      <p className={styles.noticeOk} role="status">
        ✓ تم حفظ ونشر التغييرات فوراً على صفحة يلا ستارت والـ SEO/GEO.
      </p>
    );
  }
  if (notice === "reset") {
    return (
      <p className={styles.noticeOk} role="status">
        ✓ تمت استعادة النصوص والصور الافتراضية لـ يلا ستارت.
      </p>
    );
  }
  if (notice === "invalid") {
    return (
      <p className={styles.noticeErr} role="alert">
        تعذّر الحفظ — تأكد من صحة الحقول وأن مسارات الصور تبدأ بـ / أو https://
      </p>
    );
  }
  return null;
}

export default async function AdminOnlineCmsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  await requireStaff("content.publish");
  const [cms, search] = await Promise.all([readYallaCms(), searchParams]);
  const notice = typeof search.notice === "string" ? search.notice : undefined;

  return (
    <div className={styles.cmsWrap}>
      <PageHeader
        title="محرر محتوى يلا ستارت (Full Dynamic CMS)"
        description="عدّل كافة نصوص، صور، مزايا الباقات، الأسئلة الشائعة، وإعدادات SEO/GEO لصفحة yallastart.co لحظياً بدون أي كود."
      >
        <ButtonLink href={yallaHomeUrl()} variant="secondary">
          معاينة الصفحة المباشرة ↗
        </ButtonLink>
        <ButtonLink href={ADMIN_ROUTES.online} variant="secondary">
          رجوع للوحة يلا ستارت
        </ButtonLink>
      </PageHeader>

      <NoticeBanner notice={notice} />

      <nav className={styles.quickNav} aria-label="أقسام المحرر">
        <a href="#cms-hero">1. الهيرو والصور</a>
        <a href="#cms-why">2. ليش يلا ستارت</a>
        <a href="#cms-how">3. كيف تبدأ</a>
        <a href="#cms-pricing">4. مزايا الباقات الـ 3</a>
        <a href="#cms-faq">5. الأسئلة الشائعة</a>
        <a href="#cms-seo">6. SEO &amp; GEO</a>
      </nav>

      <form action={saveYallaCmsAction} className={styles.cmsWrap}>
        <HeroCmsSection cms={cms} />
        <WhyAndHowCmsSection cms={cms} />
        <PricingAndFaqCmsSection cms={cms} />
        <SeoAndBottomCmsSection cms={cms} />
        <div className={styles.stickyBar}>
          <span>التعديلات تُنشر فوراً على yallastart.co وتُحدّث بيانات Google وAI تلقائياً.</span>
          <button type="submit" className={styles.saveBtn}>
            حفظ ونشر فوري ✓
          </button>
        </div>
      </form>

      <form action={resetYallaCmsAction}>
        <button type="submit" className={styles.resetBtn}>
          استعادة المحتوى الافتراضي
        </button>
      </form>
    </div>
  );
}
