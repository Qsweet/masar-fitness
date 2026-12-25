import { listAdminPartners } from "@masar/db";
import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { PartnerCard } from "@/components/admin/partners/partner-card";
import styles from "@/components/admin/partners/partners.module.css";
import { ButtonLink, EmptyState, Notice, PageHeader, noticeText } from "@/components/admin/ui/kit";
import { MoneyStat, Stat, StatGrid } from "@/components/admin/ui/stats";
import { PARTNER_ROUTES } from "@/config/admin-partners";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { summarizePartners, type PartnersSummary } from "@/server/admin/partners/summary";
import { getDb } from "@/server/db";
import { findLockedPartners } from "@/server/partner/throttle";

type Query = Record<string, string | string[] | undefined>;

const COUNT_PATTERN = /^\d{1,6}$/;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().partners.title };
}

/** تنبيه النجاح: نص ثابت من القاموس، أو عدّاد الرموز المضافة من الرابط بعد التحقق أنه أرقام. */
function successText(query: Query, dictionary: AdminDictionary): string | undefined {
  const { done, added, total } = query;
  const counted = typeof added === "string" && typeof total === "string";
  if (done === "partner_codes_imported" && counted) {
    return COUNT_PATTERN.test(added) && COUNT_PATTERN.test(total)
      ? fill(dictionary.partners.codes.imported, {
          added: formatNumber(Number(added)),
          total: formatNumber(Number(total)),
        })
      : undefined;
  }
  return noticeText(done, dictionary);
}

function Summary({
  summary,
  text,
}: {
  summary: PartnersSummary;
  text: AdminDictionary["partners"];
}) {
  const { stats } = text;
  const count = (value: number) => ({ count: formatNumber(value) });
  return (
    <StatGrid label={text.statsLabel}>
      <Stat
        label={stats.partners}
        value={formatNumber(summary.partners)}
        hint={fill(stats.partnersHint, count(summary.activePartners))}
      />
      <Stat
        label={stats.offers}
        value={formatNumber(summary.activeOffers)}
        hint={fill(stats.offersHint, count(summary.offers))}
      />
      <Stat
        label={stats.codes}
        value={formatNumber(summary.availableCodes)}
        hint={stats.codesHint}
      />
      <MoneyStat
        label={stats.sales}
        value={summary.sales}
        hint={fill(stats.salesHint, count(summary.redeemed))}
      />
    </StatGrid>
  );
}

/** شركاء المتجر: ملخص، ثم كل شريك ببطاقة فيها عروضه. الإضافة في صفحات مستقلة. */
export default async function PartnersPage(props: { readonly searchParams: Promise<Query> }) {
  const { staff } = await requireStaff("promotions.read");
  const dictionary = getAdminDictionary();
  const { partners: text } = dictionary;
  const [query, rows] = await Promise.all([
    props.searchParams,
    listAdminPartners(getDb(), staff.clubId),
  ]);
  const canWrite = hasPermission(staff.role, "promotions.write");
  const locked = await findLockedPartners(
    rows.map((partner) => partner.slug),
    new Date(),
  );
  const add = canWrite ? (
    <ButtonLink href={PARTNER_ROUTES.create} variant="primary">
      {text.add}
    </ButtonLink>
  ) : null;
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        {rows.length === 0 ? null : (
          <ButtonLink href={PARTNER_ROUTES.export} variant="secondary">
            {text.export}
          </ButtonLink>
        )}
        {rows.length === 0 ? null : add}
      </PageHeader>
      <Notice text={successText(query, dictionary)} />
      {rows.length === 0 ? (
        <EmptyState icon="store" title={text.empty.title} description={text.empty.lead}>
          {add}
        </EmptyState>
      ) : (
        <>
          <Summary summary={summarizePartners(rows)} text={text} />
          <div className={styles.list}>
            {rows.map((partner) => (
              <PartnerCard
                key={partner.id}
                partner={partner}
                text={text}
                errors={dictionary.errors}
                canWrite={canWrite}
                locked={locked.has(partner.slug)}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
