import { listAdminPartners } from "@masar/db";
import type { Metadata } from "next";
import { AdminForm } from "@/components/admin/admin-form";
import { OfferIdentityFields, OfferRuleFields } from "@/components/admin/partners/offer-fields";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { PARTNER_ROUTES } from "@/config/admin-partners";
import { getAdminDictionary } from "@/i18n/admin";
import { createPartnerOfferAction } from "@/server/admin/actions/partners";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

type Query = Record<string, string | string[] | undefined>;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().partners.newOffer.title };
}

/** نشر عرض تحت شريك. `?partner=` يختار الشريك مسبقًا حين يأتي الموظف من بطاقته. */
export default async function NewPartnerOfferPage(props: {
  readonly searchParams: Promise<Query>;
}) {
  const { staff } = await requireStaff("promotions.write");
  const { partners, nav, errors } = getAdminDictionary();
  const text = partners.newOffer;
  const [query, rows] = await Promise.all([
    props.searchParams,
    listAdminPartners(getDb(), staff.clubId),
  ]);
  const back = { href: ADMIN_ROUTES.partners, label: nav.partners };
  if (rows.length === 0) {
    return (
      <>
        <PageHeader title={text.title} back={back} />
        <EmptyState icon="store" title={text.noPartners}>
          <ButtonLink href={PARTNER_ROUTES.create} variant="primary">
            {partners.add}
          </ButtonLink>
        </EmptyState>
      </>
    );
  }
  return (
    <>
      <PageHeader title={text.title} description={text.lead} back={back} />
      <AdminForm action={createPartnerOfferAction} labels={{ submit: text.submit, errors }}>
        <OfferIdentityFields
          text={text}
          options={rows.map((partner) => ({ value: partner.id, label: partner.nameAr }))}
          chosenId={rows.find((partner) => partner.id === query.partner)?.id}
        />
        <OfferRuleFields partners={partners} />
      </AdminForm>
    </>
  );
}
