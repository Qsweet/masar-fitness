import type { Metadata } from "next";
import { PersonForm } from "@/components/admin/blog/person-form";
import { PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { savePersonAction } from "@/server/admin/actions/blog-people";
import { personValues, staffOptions } from "@/server/admin/blog/people-form";
import { requireStaff } from "@/server/admin/guard";
import { assetOptions } from "@/server/admin/slider/slider-view";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.people.newTitle };
}

/** شخص جديد بما أرسله المالك: مخفي بلا موافقة حتى تُسجَّل (القرار 123). */
export default async function NewPersonPage() {
  const { staff } = await requireStaff("blog.people");
  const dictionary = getAdminDictionary();
  const text = dictionary.blog.people;
  const [assets, members] = await Promise.all([
    assetOptions(staff.clubId),
    staffOptions(staff.clubId, staff.id),
  ]);
  return (
    <>
      <PageHeader
        title={text.newTitle}
        description={text.lead}
        back={{ href: ADMIN_ROUTES.blogPeople, label: text.title }}
      />
      <PersonForm
        action={savePersonAction}
        values={personValues(null)}
        assets={assets}
        staff={members}
        consentNote={null}
        dictionary={dictionary}
      />
    </>
  );
}
