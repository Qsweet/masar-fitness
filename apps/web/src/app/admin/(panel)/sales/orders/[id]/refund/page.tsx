import { findServiceEntitlement, getOrderDetail } from "@masar/db";
import {
  REFUND_REASON_MAX_LENGTH,
  REFUND_REASON_MIN_LENGTH,
  REFUND_REFERENCE_MAX_LENGTH,
  REFUND_REFERENCE_MIN_LENGTH,
} from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/admin-form";
import salesStyles from "@/components/admin/sales/sales.module.css";
import { CheckboxField, TextAreaField, TextField } from "@/components/admin/ui/fields";
import { Alert, ButtonLink, Card, PageHeader } from "@/components/admin/ui/kit";
import { orderPath } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { recordRefundAction } from "@/server/admin/actions/sales-refund";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { canRecordRefund } from "@/server/admin/sales/refund";
import { refundEffects } from "@/server/admin/sales/refund-effects";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.orders.refund.title };
}

function RefundForm({ orderId }: { readonly orderId: string }) {
  const { sales, errors } = getAdminDictionary();
  const text = sales.orders.refund;
  return (
    <AdminForm
      action={recordRefundAction}
      labels={{ submit: text.submit, errors }}
      variant="danger"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <TextField
        id="refund-reference"
        name="reference"
        label={text.reference}
        hint={text.referenceHint}
        code
        required
        minLength={REFUND_REFERENCE_MIN_LENGTH}
        maxLength={REFUND_REFERENCE_MAX_LENGTH}
      />
      <TextAreaField
        id="refund-reason"
        name="reason"
        label={text.reason}
        hint={text.reasonHint}
        rows={3}
        required
        minLength={REFUND_REASON_MIN_LENGTH}
        maxLength={REFUND_REASON_MAX_LENGTH}
      />
      <CheckboxField
        id="refund-confirmed"
        name="confirmed"
        value="yes"
        label={text.confirm}
        required
      />
    </AdminForm>
  );
}

/** تسجيل استرداد كلي تم خارج اللوحة (القراران 180 و214): أثره على حق العميل مكتوب قبل الزر. */
export default async function RecordRefundPage(
  props: PageProps<"/admin/sales/orders/[id]/refund">,
) {
  const { staff } = await requireStaff("orders.settle");
  const { id } = await props.params;
  const now = new Date();
  const detail = isUuid(id) ? await getOrderDetail(getDb(), staff.clubId, id, now) : undefined;
  if (detail === undefined) {
    notFound();
  }
  const text = getAdminDictionary().sales.orders.refund;
  const { order } = detail;
  const allowed = canRecordRefund(detail);
  const service = await findServiceEntitlement(getDb(), order.id, now);
  return (
    <>
      <PageHeader
        title={text.title}
        {...(allowed ? { description: fill(text.lead, { reference: order.reference }) } : {})}
      >
        <ButtonLink href={orderPath(order.id)} variant="ghost">
          {text.back}
        </ButtonLink>
      </PageHeader>
      {allowed ? (
        <Card title={text.consequencesTitle} narrow>
          <div className={salesStyles.stack}>
            <ul className={salesStyles.consequences} data-testid="refund-consequences">
              {refundEffects(detail, service, text).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <RefundForm orderId={order.id} />
          </div>
        </Card>
      ) : (
        <Alert tone="warning">{text.unavailable}</Alert>
      )}
    </>
  );
}
