import type { Metadata } from "next";
import { PlanStep } from "@/components/admin/sales/plan-step";
import { CheckboxField, SelectField } from "@/components/admin/ui/fields";
import { getAdminDictionary } from "@/i18n/admin";
import { formatAmount } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { endInstallmentPlanAction } from "@/server/admin/actions/installment-desk";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installmentDesk.end.title };
}

/** إنهاء الخطة واشتراكها بسبب من القائمة. لا يعيد مالًا. */
export default async function EndPage(props: PageProps<"/admin/sales/installments/[id]/end">) {
  const { staff } = await requireStaff("orders.settle");
  const { id } = await props.params;
  return (
    <PlanStep
      clubId={staff.clubId}
      id={id}
      action={endInstallmentPlanAction}
      variant="danger"
      step={(text) => text.end}
      lead={({ plan, text }) =>
        fill(text.end.lead, {
          name: plan.customerName,
          collected: formatAmount(plan.collected),
        })
      }
      fields={({ text: { end } }) => (
        <>
          <SelectField
            id="installment-end-reason"
            name="reason"
            label={end.reason}
            options={Object.entries(end.reasons).map(([value, label]) => ({ value, label }))}
          />
          <CheckboxField
            id="installment-end-confirmed"
            name="confirmed"
            value="yes"
            label={end.confirm}
            required
          />
        </>
      )}
    />
  );
}
