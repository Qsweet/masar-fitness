import { findServiceEntitlement, getOrderDetail, type ServiceEntitlementView } from "@masar/db";
import { SERVICE_TIME_ZONE, STAFF_CLOSE_REASONS } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/admin-form";
import styles from "@/components/admin/services/services.module.css";
import { SelectField } from "@/components/admin/ui/fields";
import {
  Alert,
  Card,
  Facts,
  Notice,
  noticeText,
  PageHeader,
  uiStyles,
} from "@/components/admin/ui/kit";
import { orderPath } from "@/config/admin";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatDay } from "@/i18n/admin/format";
import { formatNumber } from "@/i18n/format";
import { closeEntitlementAction } from "@/server/admin/actions/services-bookings";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { packageShape } from "@/server/admin/services/package-view";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.crumbs.close };
}

interface ViewProps {
  readonly entitlement: ServiceEntitlementView;
  readonly dictionary: AdminDictionary;
}

function EntitlementFacts({ entitlement, dictionary }: ViewProps) {
  const text = dictionary.serviceDesk.close;
  const { sessionsRemaining, validUntil } = entitlement;
  return (
    <Card title={text.facts}>
      <Facts
        items={[
          [text.service, dictionary.services.categories[entitlement.category]],
          [text.bought, packageShape(entitlement, dictionary.services.packages)],
          [text.state, text.states[entitlement.state]],
          [
            text.remaining,
            sessionsRemaining === null ? text.period : formatNumber(sessionsRemaining),
          ],
          [text.upcoming, formatNumber(entitlement.sessionsReserved)],
          [
            text.until,
            validUntil === null ? text.states.pending : formatDay(validUntil, SERVICE_TIME_ZONE),
          ],
        ]}
      />
    </Card>
  );
}

function CloseForm({ entitlement, dictionary }: ViewProps) {
  const text = dictionary.serviceDesk.close;
  return (
    <Card title={text.title}>
      <ul className={uiStyles.consequences}>
        {text.consequences.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <AdminForm
        action={closeEntitlementAction}
        labels={{ submit: text.submit, errors: dictionary.errors }}
        variant="danger"
      >
        <input type="hidden" name="orderId" value={entitlement.orderId} />
        <SelectField
          id="close-reason"
          name="reason"
          label={text.reason}
          options={[
            { value: "", label: text.chooseReason },
            ...STAFF_CLOSE_REASONS.map((value) => ({ value, label: text.reasons[value] })),
          ]}
        />
      </AdminForm>
    </Card>
  );
}

/** إغلاق باقة خدمة على طلب أُعيد ماله: للمالك والمدير (القرار 179). لا يعيد مالًا. */
export default async function CloseEntitlementPage(
  props: PageProps<"/admin/sales/orders/[id]/service">,
) {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const now = new Date();
  const order = isUuid(id) ? await getOrderDetail(getDb(), staff.clubId, id, now) : undefined;
  const entitlement =
    order === undefined ? null : await findServiceEntitlement(getDb(), order.order.id, now);
  if (order === undefined || entitlement === null) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const text = dictionary.serviceDesk.close;
  const view = { entitlement, dictionary };
  const closed = entitlement.state === "closed";
  return (
    <>
      <PageHeader
        back={{ href: orderPath(order.order.id), label: order.order.reference }}
        title={text.title}
        description={text.lead}
      />
      <Notice text={closed ? noticeText(query.done, dictionary) : undefined} />
      <div className={styles.stack}>
        <EntitlementFacts {...view} />
        {entitlement.state === "active" || entitlement.state === "expired" ? (
          <CloseForm {...view} />
        ) : (
          <Alert tone="info">{text.unavailable}</Alert>
        )}
      </div>
    </>
  );
}
