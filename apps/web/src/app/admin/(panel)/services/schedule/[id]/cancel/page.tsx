import { getServiceSlot, type AdminSlotDetail } from "@masar/db";
import { SLOT_CANCEL_REASONS } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/admin-form";
import { SelectField } from "@/components/admin/ui/fields";
import { Alert, ButtonLink, Card, PageHeader, uiStyles } from "@/components/admin/ui/kit";
import { serviceSlotPath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { cancelServiceSlotAction } from "@/server/admin/actions/services-schedule";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { slotTime } from "@/server/admin/services/schedule-view";
import { getDb } from "@/server/db";
import { cancellationMailConfigured } from "@/server/services/cancellation-mail";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.crumbs.slotCancel };
}

function ConfirmCard({
  slot,
  dictionary,
}: {
  readonly slot: AdminSlotDetail;
  readonly dictionary: AdminDictionary;
}) {
  const { cancelSlot: text, reasons } = dictionary.serviceDesk;
  const affected = slot.bookedCount;
  return (
    <Card title={`${slotTime(slot)}، ${slot.coach.name.ar}`} narrow>
      <Alert tone={affected === 0 ? "info" : "warning"}>
        {affected === 0 ? text.nobody : fill(text.affected, { count: formatNumber(affected) })}
      </Alert>
      <ul className={uiStyles.consequences}>
        {text.consequences.map((line) => (
          <li key={line}>{line}</li>
        ))}
        {affected === 0 ? null : (
          <li>{cancellationMailConfigured() ? text.mailed : text.notMailed}</li>
        )}
      </ul>
      <AdminForm
        action={cancelServiceSlotAction}
        labels={{ submit: text.submit, errors: dictionary.errors }}
        variant="danger"
      >
        <input type="hidden" name="slotId" value={slot.id} />
        <input type="hidden" name="affected" value={affected} />
        <SelectField
          id="cancel-reason"
          name="reason"
          label={text.reason}
          options={[
            { value: "", label: text.chooseReason },
            ...SLOT_CANCEL_REASONS.map((value) => ({ value, label: reasons[value] })),
          ]}
        />
      </AdminForm>
    </Card>
  );
}

/** تأكيد إلغاء موعد: عدد العملاء المتأثرين قبل الزر، وحجز يصل بعد الرسم يعيد الموظف إلى العدد الجديد. */
export default async function CancelServiceSlotPage(
  props: PageProps<"/admin/services/schedule/[id]/cancel">,
) {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const { id } = await props.params;
  const slot = isUuid(id) ? await getServiceSlot(getDb(), staff.clubId, id) : null;
  if (slot === null) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const text = dictionary.serviceDesk.cancelSlot;
  return (
    <>
      <PageHeader title={text.title}>
        <ButtonLink href={serviceSlotPath(slot.id)} variant="ghost">
          {text.back}
        </ButtonLink>
      </PageHeader>
      {slot.open && slot.startsAt > new Date() ? (
        <ConfirmCard slot={slot} dictionary={dictionary} />
      ) : (
        <Alert tone="warning">{text.unavailable}</Alert>
      )}
    </>
  );
}
