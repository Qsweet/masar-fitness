"use server";

import type { FakePaymentInput } from "@masar/payments";
import { notFound, redirect } from "next/navigation";
import { DEMO_MISMATCH_MINOR, orderPath, PAY_METHODS, type PayMethod } from "@/config/payments";
import { isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { requireCheckout } from "../checkout/flag";
import { getOrderView, isPublicToken } from "../checkout/order-view";
import { requestIp } from "../checkout/throttle";
import { requireDemoPayments } from "./demo-guard";
import { nextInstallment } from "../installments-order";
import { getPayments } from "./runtime";
import { allowOrderPaymentStart, orderPaymentTarget, throttledOrderPath } from "./start-order";
import { allowPaymentStart } from "./throttle";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function formLocale(formData: FormData): Locale {
  const locale = field(formData, "locale");
  return isLocale(locale) ? locale : notFound();
}

function formMethod(formData: FormData): PayMethod {
  const method = field(formData, "method");
  return PAY_METHODS.find((known) => known === method) ?? "moyasar";
}

/**
 * زر «ادفع الآن» في صفحة الطلب. الترتيب ثابت: العلم أولًا (404 بلا أي قراءة)، ثم المزوّد المضبوط،
 * ثم حد العنوان، ثم الطلب برمزه، ثم بدء المحاولة والتوجيه إلى صفحة المزوّد المستضافة.
 */
export async function payOrder(formData: FormData): Promise<void> {
  requireCheckout();
  const payments = getPayments();
  if (payments === null) notFound();
  const locale = formLocale(formData);
  const token = field(formData, "token");
  if (!isPublicToken(token)) notFound();
  if (!(await allowOrderPaymentStart(payments))) {
    redirect(throttledOrderPath(locale, token));
  }
  const order = await getOrderView(token);
  if (order === undefined) notFound();
  const method = formMethod(formData);
  redirect(await orderPaymentTarget({ payments, order, locale, token, method }));
}

/**
 * زر الدفعة القادمة في صفحة طلب مقسَّط (القرار 220). القسط الذي رآه العميل وحده: صفحة قديمة بقيت مفتوحة لا تبدأ
 * دفع الذي بعده، بل تعود إلى الطلب بحالته الآن.
 */
export async function payInstallment(formData: FormData): Promise<void> {
  requireCheckout();
  const payments = getPayments();
  if (payments === null) notFound();
  const locale = formLocale(formData);
  const token = field(formData, "token");
  if (!isPublicToken(token)) notFound();
  if (!(await allowOrderPaymentStart(payments))) {
    redirect(throttledOrderPath(locale, token));
  }
  const order = await getOrderView(token);
  if (order === undefined) notFound();
  const next = await nextInstallment(order.id);
  if (next === null || String(next.sequence) !== field(formData, "sequence")) {
    redirect(localizedPath(locale, orderPath(token)));
  }
  const start = {
    payments,
    order,
    locale,
    token,
    method: "moyasar",
    installment: next.sequence,
  } as const;
  redirect(await orderPaymentTarget(start));
}

const DEMO_OUTCOMES = ["paid", "failed", "mismatch", "pending"] as const;
type DemoOutcome = (typeof DEMO_OUTCOMES)[number];

function demoPayment(outcome: DemoOutcome, amountMinor: number): FakePaymentInput {
  const payments: Record<DemoOutcome, FakePaymentInput> = {
    paid: { state: "paid" },
    failed: { state: "failed" },
    mismatch: { state: "paid", amountMinor: amountMinor - DEMO_MISMATCH_MINOR },
    pending: { state: "in_progress" },
  };
  return payments[outcome];
}

/**
 * أزرار صفحة الدفع التجريبية (مزوّد الاختبار وعلى عنوان الجهاز نفسه فقط، وإلا 404): تسجّل نتيجة المحاكاة في ذاكرة المزوّد
 * ثم تعيد العميل إلى رابط العودة كما يفعل المزوّد الحقيقي. لا تمسّ الطلب: حالته تتغير بالتحقق وحده.
 */
export async function completeDemoPayment(formData: FormData): Promise<void> {
  requireCheckout();
  const { store } = await requireDemoPayments();
  const session = store.get(field(formData, "session"));
  const outcome = DEMO_OUTCOMES.find((known) => known === field(formData, "outcome"));
  if (session === undefined || outcome === undefined) {
    notFound();
  }
  // الحد نفسه لزر الدفع: تجاوزه يعيد العميل بلا تسجيل دفعة
  if (allowPaymentStart(await requestIp())) {
    const payment = demoPayment(outcome, session.request.amountMinor);
    store.addPayment(session.sessionId, payment);
  }
  redirect(session.request.successUrl);
}
