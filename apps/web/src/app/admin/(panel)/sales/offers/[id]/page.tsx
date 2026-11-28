import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShowcaseForm } from "@/components/admin/sales/showcase-form";
import { ShowcasePreviewStage } from "@/components/admin/sales/showcase-preview";
import { ShowcaseStateBadge } from "@/components/admin/sales/showcase-table";
import { Alert, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection } from "@/components/admin/ui/section";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { saveShowcaseAction } from "@/server/admin/actions/sales-showcase";
import { clubTimezone } from "@/server/admin/content/timezone";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { showcaseValues } from "@/server/admin/sales/showcase-form";
import {
  loadShowcaseRow,
  showcaseChoices,
  showcasePreviews,
} from "@/server/admin/sales/showcase-view";
import { assetOptions } from "@/server/admin/slider/slider-view";

/** عنوان ثابت: لا يُقرأ معرّف من الرابط قبل الحارس؛ عنوان العرض في رأس الصفحة. */
export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.breadcrumbs.showcaseOffer };
}

/** عرض واجهة واحد: المعاينة باللغتين بحالته الآن، ثم نموذجه (قراءة لمن لا يملك التعديل). */
export default async function ShowcaseOfferPage(props: PageProps<"/admin/sales/offers/[id]">) {
  const { staff } = await requireStaff("promotions.read");
  const { id } = await props.params;
  const now = new Date();
  const row = isUuid(id) ? await loadShowcaseRow(staff.clubId, id, now) : null;
  if (row === null) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const text = dictionary.sales.showcase;
  const timezone = await clubTimezone(staff.clubId);
  const [choices, assets, previews] = await Promise.all([
    showcaseChoices(staff.clubId, row.record.content.promotionId ?? ""),
    assetOptions(staff.clubId),
    showcasePreviews(row, now, timezone),
  ]);
  return (
    <>
      <PageHeader
        title={row.record.content.title.ar}
        description={text.edit.lead}
        badge={<ShowcaseStateBadge state={row.state} labels={text} />}
        back={{ href: ADMIN_ROUTES.showcase, label: text.title }}
      />
      <Notice text={noticeText((await props.searchParams).done, dictionary)} />
      {row.state === "not_applied" ? (
        <Alert tone="warning">{text.stateHints.not_applied}</Alert>
      ) : null}
      <SettingsSection title={text.preview.title} description={text.preview.lead} flush>
        <ShowcasePreviewStage
          previews={previews}
          state={text.states[row.state]}
          dictionary={dictionary}
        />
      </SettingsSection>
      <ShowcaseForm
        key={row.record.lockToken}
        action={saveShowcaseAction}
        id={row.record.id}
        lockToken={row.record.lockToken}
        values={showcaseValues(row.record, timezone)}
        assets={assets}
        products={choices.products}
        promotions={choices.promotions}
        canEdit={hasPermission(staff.role, "promotions.write")}
        dictionary={dictionary}
      />
    </>
  );
}
