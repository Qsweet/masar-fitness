import type { Metadata } from "next";
import { ShowcaseForm } from "@/components/admin/sales/showcase-form";
import { PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { saveShowcaseAction } from "@/server/admin/actions/sales-showcase";
import { clubTimezone } from "@/server/admin/content/timezone";
import { requireStaff } from "@/server/admin/guard";
import { newShowcaseValues } from "@/server/admin/sales/showcase-form";
import { showcaseChoices } from "@/server/admin/sales/showcase-view";
import { assetOptions } from "@/server/admin/slider/slider-view";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.showcase.new.title };
}

/** عرض واجهة جديد: النموذج بقيم البداية (واتساب، يبدأ الآن، مخفي). */
export default async function NewShowcaseOfferPage() {
  const { staff } = await requireStaff("promotions.write");
  const dictionary = getAdminDictionary();
  const text = dictionary.sales.showcase;
  const [timezone, choices, assets] = await Promise.all([
    clubTimezone(staff.clubId),
    showcaseChoices(staff.clubId, ""),
    assetOptions(staff.clubId),
  ]);
  return (
    <>
      <PageHeader
        title={text.new.title}
        description={text.new.lead}
        back={{ href: ADMIN_ROUTES.showcase, label: text.title }}
      />
      <ShowcaseForm
        action={saveShowcaseAction}
        id=""
        lockToken=""
        values={newShowcaseValues(new Date(), timezone)}
        assets={assets}
        products={choices.products}
        promotions={choices.promotions}
        canEdit
        dictionary={dictionary}
      />
    </>
  );
}
