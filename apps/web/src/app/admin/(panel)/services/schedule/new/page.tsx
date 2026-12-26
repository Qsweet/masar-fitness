import { listServiceCoaches } from "@masar/db";
import type { Metadata } from "next";
import { SlotForm } from "@/components/admin/services/slot-form";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { SERVICE_ROUTES } from "@/config/admin-services";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().serviceDesk.schedule.form.title };
}

export default async function NewServiceSlotPage() {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const coaches = (await listServiceCoaches(getDb(), staff.clubId)).filter((coach) => coach.active);
  const { services, serviceDesk, errors } = getAdminDictionary();
  const text = serviceDesk.schedule;
  return (
    <>
      <PageHeader
        back={{ href: SERVICE_ROUTES.schedule, label: text.title }}
        title={text.form.title}
        description={text.form.lead}
      />
      {coaches.length === 0 ? (
        <EmptyState icon="members" title={text.noCoaches}>
          <ButtonLink href={SERVICE_ROUTES.coachesNew} variant="primary">
            {text.addCoach}
          </ButtonLink>
        </EmptyState>
      ) : (
        <SlotForm
          coaches={coaches.map((coach) => ({
            value: coach.id,
            label: `${coach.name.ar}، ${services.categories[coach.category]}`,
          }))}
          text={text.form}
          errors={errors}
        />
      )}
    </>
  );
}
