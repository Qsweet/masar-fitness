import { getOrderDetail, listStaff, type OrderDetail } from "@masar/db";
import { hasPermission, type StaffRole } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderDiscounts, OrderItems } from "@/components/admin/sales/order-lines";
import { OrderIncidents } from "@/components/admin/sales/order-incidents";
import { OrderStatusBadge } from "@/components/admin/sales/order-parts";
import { OrderInstallments } from "@/components/admin/sales/order-installments";
import { OrderMessages } from "@/components/admin/sales/order-messages";
import {
  OrderAttempts,
  OrderMembership,
  OrderPayment,
  OrderRefunds,
} from "@/components/admin/sales/order-payments";
import { OrderFacts, OrderTotals } from "@/components/admin/sales/order-summary";
import { OrderServiceCard } from "@/components/admin/services/order-service";
import { OrderTimeline } from "@/components/admin/sales/order-timeline";
import { RevealPhone } from "@/components/admin/sales/reveal-phone";
import {
  Alert,
  ButtonLink,
  CardGrid,
  DetailLayout,
  Notice,
  noticeText,
  PageHeader,
} from "@/components/admin/ui/kit";
import { ADMIN_ROUTES, orderCancelPath, orderRefundPath, orderSettlePath } from "@/config/admin";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { requireStaff } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/form";
import { canRecordRefund } from "@/server/admin/sales/refund";
import { orderNoticeCode } from "@/server/admin/sales/order-view";
import { timelineEvents } from "@/server/admin/sales/timeline";
import { isCheckoutPreview } from "@/server/checkout/flag";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.breadcrumbs.order };
}

interface ActionsProps {
  readonly detail: OrderDetail;
  readonly role: StaffRole;
  readonly text: AdminDictionary["sales"]["orders"];
}

/**
 * أفعال الطلب المسموحة الآن: المعلّق الذي لم يبلغ مهلته وبلا محاولة حيّة يُلغى ويُسجَّل له دفع يدوي،
 * كلٌّ بصلاحيته. زر الدفع اليدوي لا يُرسم في وضع المعاينة أصلًا. الصفحتان تعيدان الفحص، والقاعدة بعدهما.
 */
function OrderActions({ detail, role, text }: ActionsProps) {
  const { order, attempts } = detail;
  const open =
    order.effectiveStatus === "pending_payment" && !attempts.some((attempt) => attempt.live);
  const canSettle = open && hasPermission(role, "orders.settle") && !isCheckoutPreview();
  const canRefund = hasPermission(role, "orders.settle") && canRecordRefund(detail);
  const canCancel = open && hasPermission(role, "orders.cancel");
  return (
    <>
      {canSettle ? (
        <ButtonLink href={orderSettlePath(order.id)} variant="primary">
          {text.detail.settle}
        </ButtonLink>
      ) : null}
      {canCancel ? (
        <ButtonLink href={orderCancelPath(order.id)}>{text.detail.cancel}</ButtonLink>
      ) : null}
      {canRefund ? (
        <ButtonLink href={orderRefundPath(order.id)}>{text.refund.open}</ButtonLink>
      ) : null}
    </>
  );
}

interface AsideProps {
  readonly detail: OrderDetail;
  readonly dictionary: AdminDictionary;
  readonly names: ReadonlyMap<string, string>;
}

/** العمود المجاور لبيانات الطلب: المجاميع، ثم الدفع، ثم الاشتراك إن وُجد. */
/** المجاميع والدفع جنبًا إلى جنب، ثم الاشتراك الناتج. */
function OrderMoney({ detail, dictionary, names }: AsideProps) {
  const { sales, audit } = dictionary;
  return (
    <>
      <CardGrid>
        <OrderTotals detail={detail} sales={sales} />
        <OrderPayment
          detail={detail}
          sales={sales}
          names={names}
          unknownStaff={audit.unknownStaff}
        />
      </CardGrid>
      <OrderMembership detail={detail} sales={sales} />
    </>
  );
}

/** ما جرى للدفع: المحاولات، ثم الحوادث، ثم الاسترداد. */
function OrderRecords({ role, ...props }: AsideProps & { readonly role: StaffRole }) {
  const { detail, dictionary } = props;
  return (
    <>
      <OrderAttempts detail={detail} dictionary={dictionary} />
      <OrderIncidents {...props} role={role} />
      <OrderRefunds detail={detail} sales={dictionary.sales} />
    </>
  );
}

async function staffNames(clubId: string): Promise<Map<string, string>> {
  const members = await listStaff(getDb(), clubId);
  return new Map(members.map((member) => [member.id, member.displayName]));
}

/** طلب معلّق وله محاولة دفع حيّة. */
function awaitsPayment({ order, attempts }: OrderDetail): boolean {
  return order.effectiveStatus === "pending_payment" && attempts.some((attempt) => attempt.live);
}

/** تفصيل الطلب من لقطته المختومة: بياناته وسطوره ومجاميعه ودفعه واشتراكه وخطه الزمني. قراءة فقط. */
export default async function OrderPage(props: PageProps<"/admin/sales/orders/[id]">) {
  const { staff } = await requireStaff("orders.read");
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const detail = isUuid(id)
    ? await getOrderDetail(getDb(), staff.clubId, id, new Date())
    : undefined;
  if (detail === undefined) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const { sales, errors } = dictionary;
  const text = sales.orders.detail;
  const { order } = detail;
  const names = await staffNames(staff.clubId);
  const reveal = hasPermission(staff.role, "customers.reveal_phone") ? (
    <RevealPhone source="order" id={order.id} labels={{ ...sales.customers.reveal, errors }} />
  ) : null;
  return (
    <>
      <PageHeader
        back={{ href: ADMIN_ROUTES.orders, label: sales.orders.title }}
        title={fill(text.title, { reference: order.reference })}
        badge={<OrderStatusBadge status={order.effectiveStatus} statuses={sales.statuses} />}
      >
        <OrderActions detail={detail} role={staff.role} text={sales.orders} />
      </PageHeader>
      <Notice text={noticeText(orderNoticeCode(query.done, detail), dictionary)} />
      {awaitsPayment(detail) ? <Alert tone="info">{text.liveAttempt}</Alert> : null}
      <DetailLayout
        aside={
          <>
            <OrderFacts
              detail={detail}
              sales={sales}
              reveal={reveal}
              showCustomerLink={hasPermission(staff.role, "customers.read")}
            />
            <OrderTimeline
              events={timelineEvents(detail.timeline, names, dictionary)}
              text={sales.orders.timeline}
              timezone={order.timeZone}
            />
          </>
        }
        main={
          <>
            <OrderItems order={order} sales={sales} />
            <OrderInstallments clubId={staff.clubId} orderId={order.id} />
            <OrderMoney detail={detail} dictionary={dictionary} names={names} />
            <OrderServiceCard orderId={order.id} role={staff.role} dictionary={dictionary} />
            <OrderDiscounts order={order} sales={sales} />
            <OrderMessages detail={detail} text={sales.messages} />
            <OrderRecords detail={detail} dictionary={dictionary} names={names} role={staff.role} />
          </>
        }
      />
    </>
  );
}
