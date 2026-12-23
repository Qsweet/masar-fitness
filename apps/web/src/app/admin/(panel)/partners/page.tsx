import type { Metadata } from "next";
import { listAdminPartners, type AdminPartnerRow } from "@masar/db";
import { ButtonLink, PageHeader } from "@/components/admin/ui/kit";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import {
  toggleOfferStatusAction,
  togglePartnerStatusAction,
} from "@/server/admin/actions/partners";
import { getDb } from "@/server/db";
import { findLockedPartners } from "@/server/partner/throttle";
import { PartnerPortalAccess } from "./partner-portal-access";
import { pinStateText } from "./pin-state";
import { CreateOfferForm, CreatePartnerForm, UploadCodesForm } from "./partner-admin-forms";
import styles from "./partner-admin.module.css";

export const metadata: Metadata = { title: "شركاء متجر مسار" };

const HALALA_PER_SAR = 100;

function PartnerKpis({ partners }: { readonly partners: readonly AdminPartnerRow[] }) {
  const allOffers = partners.flatMap((p) => p.offers);
  const activeOffers = allOffers.filter((o) => o.active).length;
  const availableCodes = allOffers.reduce((sum, o) => sum + o.availableCodesCount, 0);
  const totalGmvSar = Math.round(
    allOffers.reduce((sum, o) => sum + o.gmvMinor, 0) / HALALA_PER_SAR,
  );

  return (
    <section className={styles.kpiGrid} aria-label="ملخص شركاء المتجر">
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>إجمالي الشركاء</span>
        <strong className={styles.kpiVal}>{formatNumber(partners.length)}</strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>العروض النشطة في المتجر</span>
        <strong className={styles.kpiVal}>{formatNumber(activeOffers)}</strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>مخزون الأكواد الفريدة المتاح</span>
        <strong className={styles.kpiVal}>{formatNumber(availableCodes)}</strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>إجمالي مبيعات الشركاء (GMV)</span>
        <strong className={styles.kpiVal}>{`${formatNumber(totalGmvSar)} ر.س`}</strong>
      </div>
    </section>
  );
}

function PartnerDirectoryCard({
  partner,
  locked,
}: {
  readonly partner: AdminPartnerRow;
  readonly locked: boolean;
}) {
  return (
    <article className={styles.card}>
      <div className={styles.partnerHead}>
        <div>
          <h3 className={styles.cardTitle}>{partner.nameAr}</h3>
          <p className={styles.meta}>
            <span dir="ltr">{partner.slug}</span> · {partner.cityAr} ·{" "}
            {pinStateText(partner.pinState)}
          </p>
        </div>
        <div className={styles.partnerHead}>
          <span className={partner.active ? styles.badgeActive : styles.badgePaused}>
            {partner.active ? "نشط" : "موقوف"}
          </span>
          <form action={togglePartnerStatusAction}>
            <input type="hidden" name="partnerId" value={partner.id} />
            <input type="hidden" name="nextActive" value={partner.active ? "false" : "true"} />
            <button type="submit" className={styles.ghostBtn}>
              {partner.active ? "إيقاف الشريك" : "تفعيل الشريك"}
            </button>
          </form>
        </div>
      </div>
      <PartnerPortalAccess partnerId={partner.id} locked={locked} />
      {partner.offers.length === 0 ? (
        <p className={styles.meta}>لا توجد عروض مضافة لهذا الشريك بعد.</p>
      ) : (
        <ul className={styles.offerList}>
          {partner.offers.map((offer) => (
            <li key={offer.id} className={styles.offerItem}>
              <div className={styles.offerInfo}>
                <strong>
                  {offer.titleAr} ({offer.benefitLabelAr})
                </strong>
                <span className={styles.meta}>
                  النوع: {offer.redemptionMode} · الأكواد المتاحة: {offer.availableCodesCount} ·
                  الاستفادات: {offer.totalClaimsCount} · المؤكدة: {offer.redeemedCount}
                </span>
              </div>
              <form action={toggleOfferStatusAction}>
                <input type="hidden" name="offerId" value={offer.id} />
                <input type="hidden" name="nextActive" value={offer.active ? "false" : "true"} />
                <button type="submit" className={styles.ghostBtn}>
                  {offer.active ? "إيقاف العرض" : "تفعيل العرض"}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export default async function AdminPartnersPage() {
  const { staff } = await requireStaff("promotions.read");
  const partners = await listAdminPartners(getDb(), staff.clubId);
  const lockedSlugs = await findLockedPartners(
    partners.map((p) => p.slug),
    new Date(),
  );
  const partnerOptions = partners.map((p) => ({ id: p.id, nameAr: p.nameAr }));
  const offerOptions = partners.flatMap((p) =>
    p.offers.map((o) => ({ id: o.id, label: `${p.nameAr} — ${o.titleAr}` })),
  );

  return (
    <>
      <PageHeader
        title="شركاء متجر مسار"
        description="إدارة الشركاء السعوديين، نشر العروض والقسائم الحصرية، ورفع ملفات أكواد الخصم (CSV)."
      >
        <ButtonLink href="/admin/partners/export" variant="secondary">
          تصدير تسوية CSV
        </ButtonLink>
        <ButtonLink href="/ar/store" variant="secondary">
          معاينة المتجر
        </ButtonLink>
      </PageHeader>

      <PartnerKpis partners={partners} />

      <div className={styles.formsGrid}>
        <CreatePartnerForm />
        <CreateOfferForm partners={partnerOptions} />
        <UploadCodesForm offers={offerOptions} />
      </div>

      <section className={styles.stack} aria-label="دليل الشركاء">
        {partners.length === 0 ? (
          <div className={styles.card}>
            <p className={styles.meta}>
              لا يوجد شركاء مسجّلون في قاعدة البيانات بعد — أضف أول شريك من النموذج أعلاه ليظهر
              مباشرة في `/store`.
            </p>
          </div>
        ) : (
          partners.map((partner) => (
            <PartnerDirectoryCard
              key={partner.id}
              partner={partner}
              locked={lockedSlugs.has(partner.slug)}
            />
          ))
        )}
      </section>
    </>
  );
}
