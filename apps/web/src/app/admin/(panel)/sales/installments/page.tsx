import { getInstallmentSettings } from "@masar/db";
import type { Metadata } from "next";
import { InstallmentsForm } from "@/components/admin/sales/installments-form";
import { InstallmentsPreview } from "@/components/admin/sales/installments-preview";
import { Alert, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection, SettingsStack } from "@/components/admin/ui/section";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { installmentPreviews, installmentValues } from "@/server/admin/sales/installments";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installments.title };
}

/** «التقسيط» للمالك (القرار 220): الشروط، وما سيدفعه العميل بها. مغلق للعملاء حتى يكتمل الشراء به. */
export default async function InstallmentsPage(props: PageProps<"/admin/sales/installments">) {
  const { staff } = await requireStaff("sales.settings");
  const query = await props.searchParams;
  const { settings, lockToken } = await getInstallmentSettings(getDb(), staff.clubId);
  const previews = await installmentPreviews(staff.clubId, settings, new Date());
  const dictionary = getAdminDictionary();
  const text = dictionary.sales.installments;
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <Notice text={noticeText(query.done, dictionary)} />
      <Alert tone="info">{text.closed}</Alert>
      <SettingsStack>
        <SettingsSection title={text.preview.title} description={text.preview.lead}>
          <InstallmentsPreview previews={previews} text={text.preview} />
        </SettingsSection>
        <SettingsSection title={text.formTitle} description={text.formLead}>
          <InstallmentsForm
            lockToken={lockToken}
            values={{ ...installmentValues(settings) }}
            text={text}
            errors={dictionary.errors}
          />
        </SettingsSection>
      </SettingsStack>
    </>
  );
}
