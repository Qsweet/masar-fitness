import { getInstallmentSettings } from "@masar/db";
import type { Metadata } from "next";
import { InstallmentsForm } from "@/components/admin/sales/installments-form";
import { InstallmentsPreview } from "@/components/admin/sales/installments-preview";
import { InstallmentsSwitch } from "@/components/admin/sales/installments-switch";
import { Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection, SettingsStack } from "@/components/admin/ui/section";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import {
  installmentPreviews,
  installmentReadiness,
  installmentValues,
} from "@/server/admin/sales/installments";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installments.title };
}

/** شروط التقسيط للمالك (القرار 220): ظهوره للعملاء، وما سيدفعونه، والشروط. */
export default async function InstallmentSettingsPage(
  props: PageProps<"/admin/sales/installments/settings">,
) {
  const { staff } = await requireStaff("sales.settings");
  const query = await props.searchParams;
  const { enabled, settings, lockToken } = await getInstallmentSettings(getDb(), staff.clubId);
  const previews = await installmentPreviews(staff.clubId, settings, new Date());
  const dictionary = getAdminDictionary();
  const text = dictionary.sales.installments;
  return (
    <>
      <PageHeader
        back={{ href: ADMIN_ROUTES.installments, label: text.back }}
        title={text.title}
        description={text.lead}
      />
      <Notice text={noticeText(query.done, dictionary)} />
      <SettingsStack>
        <SettingsSection title={text.open.title} description={text.open.lead}>
          <InstallmentsSwitch
            enabled={enabled}
            readiness={await installmentReadiness()}
            text={text.open}
            errors={dictionary.errors}
          />
        </SettingsSection>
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
