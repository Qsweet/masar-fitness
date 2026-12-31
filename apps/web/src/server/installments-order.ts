import "server-only";
import {
  findInstallmentPlan,
  getOrderPaymentSummary,
  type InstallmentPlanView,
  type InstallmentView,
} from "@masar/db";
import { cache } from "react";
import { guardCheckout } from "./checkout/failure";
import { getDb } from "./db";
import { getPayments } from "./payments/runtime";

const readPlan = cache((orderId: string) =>
  guardCheckout("installments.order_plan_failed", () => findInstallmentPlan(getDb(), orderId)),
);

/** أقدم قسط يُسدَّد الآن من خطة قائمة، أو null: لا خطة، أو سُدد كله، أو انتهت. */
export function nextOf(plan: InstallmentPlanView): InstallmentView | null {
  const open = plan.status === "active" || plan.status === "suspended";
  return open ? (plan.installments.find(({ paid }) => !paid) ?? null) : null;
}

export async function nextInstallment(orderId: string): Promise<InstallmentView | null> {
  const plan = await readPlan(orderId);
  return plan === null ? null : nextOf(plan);
}

export interface OrderPlan {
  readonly plan: InstallmentPlanView;
  readonly next: InstallmentView | null;
  /** قسط يُدفع الآن عند المزوّد: يُكمَل أو يُتحقق منه. */
  readonly live: boolean;
  /** مزوّد بطاقة مضبوط. */
  readonly payable: boolean;
}

/** خطة تقسيط الطلب لصفحته (القرار 220)، أو null لطلب مدفوع كاملًا. */
export async function orderPlan(orderId: string): Promise<OrderPlan | null> {
  const plan = await readPlan(orderId);
  if (plan === null) {
    return null;
  }
  const next = nextOf(plan);
  const { liveAttempt } =
    next === null
      ? { liveAttempt: null }
      : await guardCheckout("payment.summary_read_failed", () =>
          getOrderPaymentSummary(getDb(), orderId),
        );
  return { plan, next, live: liveAttempt !== null, payable: getPayments() !== null };
}

export interface CustomerPlan extends OrderPlan {
  readonly token: string;
}

/** خطة صاحب الجلسة القائمة لحسابه، أو null. خطة واحدة قائمة لكل عميل. */
export async function customerPlan(customerId: string): Promise<CustomerPlan | null> {
  const row = await guardCheckout("installments.account_plan_failed", () =>
    getDb().installmentPlan.findFirst({
      where: { customerId, status: { in: ["active", "suspended"] } },
      orderBy: { agreedAt: "desc" },
      select: { orderId: true, order: { select: { publicToken: true } } },
    }),
  );
  const plan = row === null ? null : await orderPlan(row.orderId);
  return row === null || plan === null ? null : { ...plan, token: row.order.publicToken };
}
