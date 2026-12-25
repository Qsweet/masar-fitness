import { listAdminPartners, type AdminPartnerRow } from "@masar/db";
import type { Metadata } from "next";
import { AdminForm } from "@/components/admin/admin-form";
import { FileField, SelectField, TextAreaField } from "@/components/admin/ui/fields";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection } from "@/components/admin/ui/section";
import { ADMIN_ROUTES } from "@/config/admin";
import { MAX_PARTNER_CODES_BATCH, PARTNER_ROUTES } from "@/config/admin-partners";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { uploadOfferCodesAction } from "@/server/admin/actions/partners";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

type Query = Record<string, string | string[] | undefined>;

const CODES_ROWS = 8;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().partners.codes.title };
}

/** العروض التي لها مخزون رموز، باسم الشريك قبل عنوان العرض. */
function uniqueCodeOffers(rows: readonly AdminPartnerRow[]) {
  return rows.flatMap((partner) =>
    partner.offers
      .filter((offer) => offer.redemptionMode === "unique_code")
      .map((offer) => ({ value: offer.id, label: `${partner.nameAr}: ${offer.titleAr}` })),
  );
}

/** إضافة رموز خصم إلى عرض بطريقة «رمز خاص بكل عضو». `?offer=` يختار العرض مسبقًا. */
export default async function PartnerCodesPage(props: { readonly searchParams: Promise<Query> }) {
  const { staff } = await requireStaff("promotions.write");
  const { partners, nav, errors } = getAdminDictionary();
  const text = partners.codes;
  const [query, rows] = await Promise.all([
    props.searchParams,
    listAdminPartners(getDb(), staff.clubId),
  ]);
  const offers = uniqueCodeOffers(rows);
  const back = { href: ADMIN_ROUTES.partners, label: nav.partners };
  if (offers.length === 0) {
    return (
      <>
        <PageHeader title={text.title} back={back} />
        <EmptyState icon="store" title={text.noOffers}>
          <ButtonLink href={PARTNER_ROUTES.offerCreate} variant="primary">
            {partners.partner.addOffer}
          </ButtonLink>
        </EmptyState>
      </>
    );
  }
  const chosen = offers.find((offer) => offer.value === query.offer);
  return (
    <>
      <PageHeader title={text.title} description={text.lead} back={back} />
      <SettingsSection
        title={text.section}
        description={fill(text.sectionLead, { max: formatNumber(MAX_PARTNER_CODES_BATCH) })}
      >
        <AdminForm action={uploadOfferCodesAction} labels={{ submit: text.submit, errors }}>
          <SelectField
            id="codes-offer"
            name="offerId"
            label={text.offer}
            {...(chosen === undefined ? {} : { defaultValue: chosen.value })}
            options={offers}
          />
          <FileField
            id="codes-file"
            name="codesFile"
            label={text.file}
            hint={text.fileHint}
            accept=".csv,text/csv,text/plain"
          />
          <TextAreaField
            id="codes-text"
            name="codesText"
            label={text.text}
            dir="ltr"
            rows={CODES_ROWS}
            spellCheck={false}
          />
        </AdminForm>
      </SettingsSection>
    </>
  );
}
