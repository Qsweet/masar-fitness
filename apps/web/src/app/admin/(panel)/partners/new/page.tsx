import type { Metadata } from "next";
import { AdminForm } from "@/components/admin/admin-form";
import {
  PartnerAccessFields,
  PartnerIdentityFields,
} from "@/components/admin/partners/partner-fields";
import { PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { createPartnerAction } from "@/server/admin/actions/partners";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().partners.newPartner.title };
}

/** إضافة شريك: بياناته الظاهرة للعضو، ثم بوابته وعمولته. الحفظ يعود إلى القائمة. */
export default async function NewPartnerPage() {
  await requireStaff("promotions.write");
  const { partners, nav, errors } = getAdminDictionary();
  const text = partners.newPartner;
  return (
    <>
      <PageHeader
        title={text.title}
        description={text.lead}
        back={{ href: ADMIN_ROUTES.partners, label: nav.partners }}
      />
      <AdminForm action={createPartnerAction} labels={{ submit: text.submit, errors }}>
        <PartnerIdentityFields partners={partners} />
        <PartnerAccessFields text={text} />
      </AdminForm>
    </>
  );
}
