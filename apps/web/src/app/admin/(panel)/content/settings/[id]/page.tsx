import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publishHref } from "@/components/admin/content/publish-href";
import { SettingBadges } from "@/components/admin/settings/setting-badges";
import { SettingForm } from "@/components/admin/settings/setting-form";
import { ButtonLink, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection, SettingsStack } from "@/components/admin/ui/section";
import { ADMIN_ROUTES, contentPreviewHref, PREVIEW_DRAFT } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { settingText } from "@/i18n/admin/setting-text";
import { loadSettingView, settingPreviewPath } from "@/server/admin/content/setting-view";
import { requireStaff } from "@/server/admin/guard";

/** عنوان ثابت: لا يُقرأ معرّف من الرابط قبل الحارس (قاعدة «الحارس أولًا»)؛ اسم الإعداد في رأس الصفحة. */
export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().settings.title };
}

/**
 * إعداد منظَّم واحد (ADMIN_A3_CONTENT §9): نموذجه من شكله في لوحة قسم، وحالته في المسودة. الحفظ لا يغيّر
 * الموقع حتى ينشر من يملك النشر. حقائق النادي قراءةً لمن لا يملك `content.facts`.
 */
export default async function ContentSettingPage(props: PageProps<"/admin/content/settings/[id]">) {
  const { staff } = await requireStaff("content.read");
  const { id } = await props.params;
  const view = (await loadSettingView(staff.clubId, id, staff.role)) ?? notFound();
  const dictionary = getAdminDictionary();
  const text = settingText(dictionary, view.id) ?? notFound();
  const { settings } = dictionary;
  return (
    <>
      <PageHeader
        title={text.title}
        back={{ href: ADMIN_ROUTES.contentSettings, label: settings.title }}
      >
        <ButtonLink href={contentPreviewHref(PREVIEW_DRAFT, settingPreviewPath(view.id))}>
          {settings.form.previewLink}
        </ButtonLink>
        <ButtonLink href={publishHref(staff.role)}>{settings.form.publishLink}</ButtonLink>
      </PageHeader>
      <Notice text={noticeText((await props.searchParams).done, dictionary)} />
      <SettingsStack>
        <SettingsSection
          title={text.title}
          description={text.lead}
          aside={<SettingBadges view={view} text={settings} />}
          testId="setting-section"
        >
          <SettingForm
            key={`${view.lockToken}:${view.status}`}
            id={view.id}
            shape={view.shape}
            values={view.values}
            lockToken={view.lockToken}
            overridden={view.overridden}
            canEdit={view.canEdit}
            text={text}
            ui={settings.form}
            locales={dictionary.content.locales}
            errors={dictionary.errors}
          />
        </SettingsSection>
      </SettingsStack>
    </>
  );
}
