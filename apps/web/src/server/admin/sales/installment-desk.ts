import "server-only";
import {
  endInstallmentPlan,
  getInstallmentDeskPlan,
  listInstallmentPlans,
  PLAN_DESK_VIEWS,
  PLAN_END_REASONS,
  recordInstallmentPayment,
  resendInstallmentMessage,
  confirmInstallmentMessage,
  rescheduleInstallment,
  staffActor,
  type DeskPlan,
  type DeskTarget,
  type PlanDeskPage,
  type PlanDeskView,
} from "@masar/db";
import {
  DomainError,
  err,
  INSTALLMENT_NOTICES,
  parsePlainDate,
  plainDateInZone,
  validateManualPayment,
  type PlainDate,
  type Result,
} from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";
import { isCheckoutPreview } from "../../checkout/flag";
import { getDb } from "../../db";
import { isUuid } from "../form";
import type { StaffContext } from "../session";

/** خطط التقسيط في اللوحة (القرار 220، الدفعة 4): قراءة القائمة من الرابط، وتحقق أفعال الموظف قبل القاعدة. */
export const PLANS_PAGE_SIZE = 25;
const SEARCH_MAX_LENGTH = 60;
const MAX_PAGE = 10_000;

export interface PlansFilter {
  readonly view: PlanDeskView;
  readonly search: string | null;
  readonly page: number;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;

/** بلا تبويب في الرابط: من يحتاج متابعة. البحث يشمل كل الخطط. */
export function parsePlansQuery(query: Query): PlansFilter {
  const text = typeof query.q === "string" ? query.q.trim() : "";
  const search = text === "" || text.length > SEARCH_MAX_LENGTH ? null : text;
  const page = Number(query.page);
  const fallback = search === null ? "attention" : "all";
  return {
    view: PLAN_DESK_VIEWS.find((view) => view === query.view) ?? fallback,
    search,
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
  };
}

export function plansHref({ view, search, page }: PlansFilter): string {
  const params = new URLSearchParams({ view });
  if (search !== null) params.set("q", search);
  if (page > 1) params.set("page", String(page));
  return `${ADMIN_ROUTES.installments}?${params.toString()}`;
}

export function loadPlans(clubId: string, filter: PlansFilter, now: Date): Promise<PlanDeskPage> {
  const { view, search, page } = filter;
  return listInstallmentPlans(getDb(), {
    ...{ clubId, view, page, pageSize: PLANS_PAGE_SIZE, now },
    ...(search === null ? {} : { search }),
  });
}

/** null: لا خطة بهذا المعرّف في نادي الموظف. */
export async function loadPlan(clubId: string, id: string, now: Date): Promise<DeskPlan | null> {
  return isUuid(id) ? getInstallmentDeskPlan(getDb(), clubId, id, now) : null;
}

/** تسجيل المال مغلق في وضع المعاينة كالدفع اليدوي للطلب (القرار 59). */
export function canRecordInstallments(): boolean {
  return !isCheckoutPreview();
}

type Done = Result<unknown, DomainError>;

function invalid(reason: string, field?: string): Result<never, DomainError> {
  return err(new DomainError("validation", reason, field === undefined ? {} : { field }));
}

function target(context: StaffContext, orderId: string, now: Date): DeskTarget {
  const { clubId, id } = context.staff;
  return { orderId, clubId, actor: staffActor(id), now };
}

export interface PaymentForm {
  readonly sequence: number;
  readonly method: string;
  readonly externalReference: string;
  readonly receivedOn: string;
  readonly confirmed: boolean;
}

/** يوم الاستلام بعد يوم إنشاء الطلب، كالدفع اليدوي للطلب. المبلغ من القسط لا من النموذج. */
export async function payInstallmentByHand(
  context: StaffContext,
  orderId: string,
  form: PaymentForm,
  now: Date,
): Promise<Done> {
  if (!canRecordInstallments()) return invalid("orders.settle_preview_refused");
  if (!form.confirmed) return invalid("installments.confirmation_required");
  const plan = await loadPlan(context.staff.clubId, orderId, now);
  if (plan === null) return invalid("order.not_found");
  const receivedOn = parsePlainDate(form.receivedOn);
  if (!receivedOn.ok) return invalid("manual_payment.received_on_invalid");
  const details = validateManualPayment(
    { ...form, receivedOn: receivedOn.value, note: "" },
    { orderCreatedOn: plainDateInZone(plan.orderCreatedAt, plan.timeZone), today: plan.today },
  );
  if (!details.ok) return details;
  return recordInstallmentPayment(getDb(), {
    ...{ orderId, clubId: context.staff.clubId, staffId: context.staff.id, now },
    ...{ sequence: form.sequence, details: details.value },
  });
}

export interface RescheduleForm {
  readonly sequence: number;
  readonly dueOn: string;
  readonly scope: string;
}

export async function moveInstallment(
  context: StaffContext,
  orderId: string,
  form: RescheduleForm,
  now: Date,
): Promise<Done> {
  const dueOn: Result<PlainDate, DomainError> = parsePlainDate(form.dueOn);
  if (!dueOn.ok || (form.scope !== "one" && form.scope !== "rest")) {
    return invalid("installments.due_on_invalid");
  }
  return rescheduleInstallment(getDb(), {
    ...target(context, orderId, now),
    ...{ sequence: form.sequence, dueOn: dueOn.value, shiftRest: form.scope === "rest" },
  });
}

export async function endPlan(
  context: StaffContext,
  orderId: string,
  form: { readonly reason: string; readonly confirmed: boolean },
  now: Date,
): Promise<Done> {
  const reason = PLAN_END_REASONS.find((known) => known === form.reason);
  if (reason === undefined) return invalid("installments.end_reason_invalid");
  if (!form.confirmed) return invalid("installments.confirmation_required");
  return endInstallmentPlan(getDb(), { ...target(context, orderId, now), reason });
}

/** `told`: الموظف أبلغ العميل بنفسه، فتُعد المهلة من اليوم. غيره: تُعاد الرسالة. */
export async function settleMessage(
  context: StaffContext,
  orderId: string,
  form: { readonly sequence: number; readonly kind: string; readonly told: boolean },
  now: Date,
): Promise<Done> {
  const kind = INSTALLMENT_NOTICES.find((known) => known === form.kind);
  if (kind === undefined) return invalid("sales.invalid_request");
  const settle = form.told ? confirmInstallmentMessage : resendInstallmentMessage;
  return settle(getDb(), {
    ...target(context, orderId, now),
    ...{ sequence: form.sequence, kind },
  });
}
