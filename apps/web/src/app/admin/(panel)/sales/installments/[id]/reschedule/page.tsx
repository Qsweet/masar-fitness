import { addDays, formatPlainDate, MAX_POSTPONE_DAYS } from "@masar/domain";
import type { Metadata } from "next";
import { PlanStep } from "@/components/admin/sales/plan-step";
import { DateField, SelectField } from "@/components/admin/ui/fields";
import { getAdminDictionary } from "@/i18n/admin";
import { formatPlainDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { rescheduleInstallmentAction } from "@/server/admin/actions/installment-desk";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installmentDesk.reschedule.title };
}

/** موعد جديد للقسط التالي، وحده أو مع ما بعده. */
export default async function ReschedulePage(
  props: PageProps<"/admin/sales/installments/[id]/reschedule">,
) {
  const { staff } = await requireStaff("orders.settle");
  const { id } = await props.params;
  return (
    <PlanStep
      clubId={staff.clubId}
      id={id}
      action={rescheduleInstallmentAction}
      step={(text) => text.reschedule}
      lead={({ next, text }) =>
        fill(text.reschedule.lead, {
          n: formatNumber(next.sequence),
          due: formatPlainDay(next.dueOn),
        })
      }
      fields={({ plan, text: { reschedule } }) => (
        <>
          <DateField
            id="installment-due"
            name="dueOn"
            label={reschedule.dueOn}
            hint={fill(reschedule.dueOnHint, { days: formatNumber(MAX_POSTPONE_DAYS) })}
            min={formatPlainDate(plan.today)}
            max={formatPlainDate(addDays(plan.today, MAX_POSTPONE_DAYS))}
            required
          />
          <SelectField
            id="installment-scope"
            name="scope"
            label={reschedule.scope}
            options={Object.entries(reschedule.scopes).map(([value, label]) => ({ value, label }))}
          />
        </>
      )}
    />
  );
}
