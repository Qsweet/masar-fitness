import { getOrderDetail, listStaff, type DeskPlan } from "@masar/db";
import { hasPermission, type StaffRole } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderTimeline } from "@/components/admin/sales/order-timeline";
import { PlanFacts, PlanMessages, PlanSchedule } from "@/components/admin/sales/plan-desk-detail";
import { outlookText, PlanBadge, type DeskText } from "@/components/admin/sales/plan-desk-parts";
import { RevealPhone } from "@/components/admin/sales/reveal-phone";
import {
  Alert,
  ButtonLink,
  DetailLayout,
  Notice,
  noticeText,
  PageHeader,
} from "@/components/admin/ui/kit";
import { ADMIN_ROUTES, installmentStepPath } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { requireStaff } from "@/server/admin/guard";
import { canRecordInstallments, loadPlan } from "@/server/admin/sales/installment-desk";
import { timelineEvents } from "@/server/admin/sales/timeline";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installmentDesk.plan.title };
}

/** أفعال الخطة القائمة لمن يسجّل الدفع. كل فعل بصفحته وعواقبه، والخادم يعيد الفحص. */
function PlanActions({ plan, text }: { readonly plan: DeskPlan; readonly text: DeskText }) {
  const { actions } = text.plan;
  return (
    <>
      {canRecordInstallments() ? (
        <ButtonLink href={installmentStepPath(plan.orderId, "payment")} variant="primary">
          {actions.payment}
        </ButtonLink>
      ) : null}
      <ButtonLink href={installmentStepPath(plan.orderId, "reschedule")}>
        {actions.reschedule}
      </ButtonLink>
      <ButtonLink href={installmentStepPath(plan.orderId, "end")} variant="ghost">
        {actions.end}
      </ButtonLink>
    </>
  );
}

const TONES = {
  upcoming: "info",
  unsent: "warning",
  grace: "warning",
  late: "danger",
  suspended: "danger",
} as const;

/** ما يحدث الآن، وما على الموظف فعله بيده ما دام الدخول بالبوابة وركاز. */
function Outlook({ plan, text }: { readonly plan: DeskPlan; readonly text: DeskText }) {
  const stopped = plan.status === "suspended" || plan.status === "defaulted";
  const ended = plan.status === "completed" ? "success" : "info";
  return (
    <>
      <Alert tone={plan.outlook === null ? ended : TONES[plan.outlook.stage]}>
        {outlookText(plan, text.plan.outlook)}
      </Alert>
      {stopped ? <Alert tone="info">{text.plan.gate}</Alert> : null}
    </>
  );
}

async function planTimeline(clubId: string, orderId: string, now: Date) {
  const [detail, staff] = await Promise.all([
    getOrderDetail(getDb(), clubId, orderId, now),
    listStaff(getDb(), clubId),
  ]);
  const names = new Map(staff.map((member) => [member.id, member.displayName]));
  return timelineEvents(detail?.timeline ?? [], names, getAdminDictionary());
}

function phoneReveal(role: StaffRole, orderId: string) {
  const { sales, errors } = getAdminDictionary();
  return hasPermission(role, "customers.reveal_phone") ? (
    <RevealPhone source="order" id={orderId} labels={{ ...sales.customers.reveal, errors }} />
  ) : null;
}

/** خطة واحدة: ما يحدث الآن، ثم الدفعات والرسائل، وبجانبها الاتفاق وما جرى. */
export default async function PlanPage(props: PageProps<"/admin/sales/installments/[id]">) {
  const { staff } = await requireStaff("orders.read");
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const now = new Date();
  const plan = await loadPlan(staff.clubId, id, now);
  if (plan === null) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const text = dictionary.sales.installmentDesk;
  const canAct = plan.outlook !== null && hasPermission(staff.role, "orders.settle");
  return (
    <>
      <PageHeader
        back={{ href: ADMIN_ROUTES.installments, label: text.title }}
        title={fill(text.plan.heading, { name: plan.customerName })}
        badge={<PlanBadge plan={plan} text={text} />}
      >
        {canAct ? <PlanActions plan={plan} text={text} /> : null}
      </PageHeader>
      <Notice text={noticeText(query.done, dictionary)} />
      <Outlook plan={plan} text={text} />
      <DetailLayout
        aside={
          <PlanFacts
            plan={plan}
            text={text}
            reveal={phoneReveal(staff.role, plan.orderId)}
            showCustomer={hasPermission(staff.role, "customers.read")}
          />
        }
        main={
          <>
            <PlanSchedule plan={plan} text={text} />
            <PlanMessages plan={plan} text={text} errors={dictionary.errors} canAct={canAct} />
            <OrderTimeline
              events={await planTimeline(staff.clubId, plan.orderId, now)}
              text={dictionary.sales.orders.timeline}
              timezone={plan.timeZone}
            />
          </>
        }
      />
    </>
  );
}
