import type { Metadata } from "next";
import { publishHref } from "@/components/admin/content/publish-href";
import { SettingsTable } from "@/components/admin/settings/settings-table";
import { TableCard } from "@/components/admin/ui/data-table";
import { ButtonLink, PageHeader } from "@/components/admin/ui/kit";
import { contentPreviewHref, PREVIEW_DRAFT } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { loadSettingViews, SETTING_GROUPS } from "@/server/admin/content/setting-view";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().settings.title };
}

const GROUP_ORDER = ["club", "home", "pages", "yalla"] as const;

/**
 * إعدادات الموقع المنظَّمة (ADMIN_A3_CONTENT §5، §9): بيانات النادي، والرئيسية وشريط الإعلان، والصفحات، ويلا ستارت.
 * لكل إعداد حالته في المسودة وما فيه «بانتظار تأكيد المالك». التعديل في المسودة، والنشر من صفحة النشر.
 */
export default async function ContentSettingsPage() {
  const { staff } = await requireStaff("content.read");
  const dictionary = getAdminDictionary();
  const text = dictionary.settings;
  const views = await loadSettingViews(staff.clubId, staff.role);
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        <ButtonLink href={contentPreviewHref(PREVIEW_DRAFT)}>{text.form.previewLink}</ButtonLink>
        <ButtonLink href={publishHref(staff.role)}>{text.form.publishLink}</ButtonLink>
      </PageHeader>
      {GROUP_ORDER.map((group) => (
        <TableCard key={group} title={text.groups[group]}>
          <SettingsTable
            group={group}
            views={views.filter((view) => SETTING_GROUPS[group].includes(view.id))}
            text={text}
          />
        </TableCard>
      ))}
    </>
  );
}
