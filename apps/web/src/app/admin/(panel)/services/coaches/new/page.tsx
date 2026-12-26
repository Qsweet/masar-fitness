import type { Metadata } from "next";
import { CoachForm } from "@/components/admin/services/coach-form";
import { Alert, PageHeader } from "@/components/admin/ui/kit";
import { SERVICE_ROUTES } from "@/config/admin-services";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { COACH_ACTIVE } from "@/server/admin/services/coach-form";
import { assetOptions } from "@/server/admin/slider/slider-view";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.coaches.newTitle };
}

export default async function NewServiceCoachPage() {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const dictionary = getAdminDictionary();
  const text = dictionary.services.coaches;
  return (
    <>
      <PageHeader
        back={{ href: SERVICE_ROUTES.coaches, label: text.title }}
        title={text.newTitle}
        description={text.newLead}
      />
      <Alert tone="info">{text.consent}</Alert>
      <CoachForm
        target={null}
        values={{ active: COACH_ACTIVE }}
        assets={await assetOptions(staff.clubId)}
        dictionary={dictionary}
      />
    </>
  );
}
