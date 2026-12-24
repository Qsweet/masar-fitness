import { getOrderDetail } from "@masar/db";
import {
  INCIDENT_NOTE_MAX_LENGTH,
  INCIDENT_NOTE_MIN_LENGTH,
  INCIDENT_OUTCOMES,
} from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/admin-form";
import salesStyles from "@/components/admin/sales/sales.module.css";
import { SelectField, TextAreaField } from "@/components/admin/ui/fields";
import { Alert, ButtonLink, Card, PageHeader } from "@/components/admin/ui/kit";
import { orderPath, orderSettlePath } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { resolveIncidentAction } from "@/server/admin/actions/sales-incident";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { incidentEffects } from "@/server/admin/sales/incident-effects";
import { closableIncident } from "@/server/admin/sales/order-view";
import { isCheckoutPreview } from "@/server/checkout/flag";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.orders.incident.title };
}

interface ResolveFormProps {
  readonly orderId: string;
  readonly incidentId: string;
}

function ResolveForm({ orderId, incidentId }: ResolveFormProps) {
  const { sales, errors } = getAdminDictionary();
  const text = sales.orders.incident;
  return (
    <AdminForm
      action={resolveIncidentAction}
      labels={{ submit: text.submit, errors }}
      variant="danger"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="incidentId" value={incidentId} />
      <SelectField
        id="incident-outcome"
        name="outcome"
        label={text.outcome}
        // لا نتيجة مختارة مسبقًا: الإغلاق نهائي، والخادم يرفض الفارغ
        options={[
          { value: "", label: text.choose },
          ...INCIDENT_OUTCOMES.map((outcome) => ({
            value: outcome,
            label: text.outcomes[outcome],
          })),
        ]}
      />
      <TextAreaField
        id="incident-note"
        name="note"
        label={text.note}
        hint={text.noteHint}
        rows={3}
        required
        minLength={INCIDENT_NOTE_MIN_LENGTH}
        maxLength={INCIDENT_NOTE_MAX_LENGTH}
      />
    </AdminForm>
  );
}

/**
 * تأكيد إغلاق حادثة دفع معكوسة (ENG-078): أثر الإغلاق على اشتراك هذا الطلب مكتوب قبل الزر، لأن الإغلاق
 * قد يحرر مدة محجوزة. الخدمة تعيد كل فحص تحت القفل.
 */
export default async function ResolveIncidentPage(
  props: PageProps<"/admin/sales/orders/[id]/incident">,
) {
  const { staff } = await requireStaff("orders.settle");
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const detail = isUuid(id)
    ? await getOrderDetail(getDb(), staff.clubId, id, new Date())
    : undefined;
  if (detail === undefined) {
    notFound();
  }
  const text = getAdminDictionary().sales.orders.incident;
  const { order } = detail;
  const incident = closableIncident(detail, query.incident);
  const back = (
    <ButtonLink href={orderPath(order.id)} variant="ghost">
      {text.back}
    </ButtonLink>
  );
  if (incident === undefined) {
    return (
      <>
        <PageHeader title={text.title}>{back}</PageHeader>
        <Alert tone="warning">{text.unavailable}</Alert>
      </>
    );
  }
  return (
    <>
      <PageHeader title={text.title} description={fill(text.lead, { reference: order.reference })}>
        {back}
      </PageHeader>
      <Card title={text.consequencesTitle} narrow>
        <div className={salesStyles.stack}>
          <ul className={salesStyles.consequences} data-testid="incident-consequences">
            {[...text.consequences, ...incidentEffects(detail, text)].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {order.effectiveStatus === "pending_payment" && !isCheckoutPreview() ? (
            <div>
              <ButtonLink href={orderSettlePath(order.id)}>{text.settleFirst}</ButtonLink>
            </div>
          ) : null}
          <ResolveForm orderId={order.id} incidentId={incident.id} />
        </div>
      </Card>
    </>
  );
}
