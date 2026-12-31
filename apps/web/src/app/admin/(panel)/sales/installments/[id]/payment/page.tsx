import { formatPlainDate, plainDateInZone } from "@masar/domain";
import type { Metadata } from "next";
import { PlanStep } from "@/components/admin/sales/plan-step";
import { CheckboxField, DateField, SelectField, TextField } from "@/components/admin/ui/fields";
import { getAdminDictionary } from "@/i18n/admin";
import { formatAmount } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { payInstallmentAction } from "@/server/admin/actions/installment-desk";
import { requireStaff } from "@/server/admin/guard";
import { canRecordInstallments } from "@/server/admin/sales/installment-desk";

const REFERENCE_MAX_LENGTH = 64;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installmentDesk.payment.title };
}

/** قسط استلمه الموظف: الطريقة ورقمها ويومه. المبلغ من الاتفاق ولا يُكتب. */
export default async function PaymentPage(
  props: PageProps<"/admin/sales/installments/[id]/payment">,
) {
  const { staff } = await requireStaff("orders.settle");
  const { id } = await props.params;
  return (
    <PlanStep
      clubId={staff.clubId}
      id={id}
      available={canRecordInstallments()}
      action={payInstallmentAction}
      step={(text) => text.payment}
      lead={({ next, text }) =>
        fill(text.payment.lead, {
          n: formatNumber(next.sequence),
          amount: formatAmount(next.amount),
        })
      }
      fields={({ plan, next, text: { payment } }) => (
        <>
          <SelectField
            id="installment-method"
            name="method"
            label={payment.method}
            options={Object.entries(payment.methods).map(([value, label]) => ({ value, label }))}
          />
          <TextField
            id="installment-reference"
            name="externalReference"
            label={payment.reference}
            hint={payment.referenceHint}
            dir="ltr"
            autoComplete="off"
            maxLength={REFERENCE_MAX_LENGTH}
            required
          />
          <DateField
            id="installment-received"
            name="receivedOn"
            label={payment.receivedOn}
            defaultValue={formatPlainDate(plan.today)}
            min={formatPlainDate(plainDateInZone(plan.orderCreatedAt, plan.timeZone))}
            max={formatPlainDate(plan.today)}
            required
          />
          <CheckboxField
            id="installment-confirmed"
            name="confirmed"
            value="yes"
            label={fill(payment.confirm, { amount: formatAmount(next.amount) })}
            required
          />
        </>
      )}
    />
  );
}
