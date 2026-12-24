/**
 * محاكي تابي وتمارا للاختبارات وحدها: `fetch` في الذاكرة بحالات وثائقهما، بلا أي شبكة. يحاكي ما
 * نفهمه من الوثائق ولا يثبت سلوك المزوّد الفعلي (يلزمه Sandbox).
 */
import { randomUUID } from "node:crypto";
import type { TabbyConfig, TamaraConfig } from "./config";

export const SIM_TABBY: TabbyConfig = {
  secretKey: "sk_test_simulated",
  merchantCode: "SIM",
  apiBase: "https://api.tabby.sa",
};
export const SIM_TAMARA: TamaraConfig = {
  apiToken: "simulated-api-token",
  notificationToken: "simulated-notification-token",
  sandbox: true,
};

export interface SimulatedPayment {
  readonly provider: "tabby" | "tamara";
  readonly id: string;
  /** مرجع طلبنا كما وصل في طلب الإنشاء. */
  reference: string;
  /** المبلغ بالريال كما وصل: نصًّا من Tabby ورقمًا من Tamara. */
  amount: string | number;
  status: string;
  captured: number;
  captures: { amount: string }[];
  refunds: { amount: string }[];
  /** بيئة الدفعة كما يقولها Tabby (`is_test`). */
  isTest: boolean;
}

interface JsonBody {
  readonly payment?: { readonly amount: string; readonly order: { readonly reference_id: string } };
  readonly order_reference_id?: string;
  readonly total_amount?: { readonly amount: number };
  readonly amount?: string;
}

const NOT_FOUND = 404;
const CONFLICT = 409;

function tabbyJson(payment: SimulatedPayment) {
  const { id, status, amount, captures, refunds, reference, isTest } = payment;
  const order = { reference_id: reference };
  return { id, status, amount, currency: "SAR", is_test: isTest, order, captures, refunds };
}

function tamaraJson(payment: SimulatedPayment) {
  const money = { amount: payment.amount, currency: "SAR" };
  return {
    order_id: payment.id,
    order_reference_id: payment.reference,
    status: payment.status,
    total_amount: money,
    authorized_amount: money,
  };
}

export class BnplSimulator {
  readonly payments = new Map<string, SimulatedPayment>();
  readonly calls: { readonly method: string; readonly url: string }[] = [];
  /** الردود المفقودة: يُنفَّذ الطلب عند المزوّد ثم ينقطع الرد (بعدد النداءات المطابقة). */
  private lost: { readonly pattern: RegExp; left: number } | null = null;

  loseReplies(pattern: RegExp, count: number): void {
    this.lost = { pattern, left: count };
  }

  /** كل قراءة تُرفض بهذه الحالة (مفتاح مبدَّل مثلًا) حتى تُعاد إلى null. */
  rejectReads: number | null = null;

  only(provider: "tabby" | "tamara"): SimulatedPayment {
    const [payment, extra] = [...this.payments.values()].filter((p) => p.provider === provider);
    if (payment === undefined || extra !== undefined) throw new Error(`expected one ${provider}`);
    return payment;
  }

  /** حساب تمارا بتفويض أو تحصيل آلي: الموافقة تنتقل وحدها إلى هذه الحالة. */
  tamaraAuto: "authorised" | "fully_captured" | null = null;
  /** تمارا تسبق نداءنا: الطلب ينتقل بين قراءتنا وتفويضنا، والنداء يُرفض برمز `reply`. */
  tamaraRace: { readonly status: string; readonly reply: number } | null = null;

  /** العميل وافق عند المزوّد: ينتظر التحصيل (Tabby) أو التفويض (Tamara). */
  approve(payment: SimulatedPayment): void {
    if (payment.provider === "tamara" && this.tamaraAuto !== null) {
      payment.status = this.tamaraAuto;
      payment.captured += 1;
      return;
    }
    payment.status = payment.provider === "tabby" ? "AUTHORIZED" : "approved";
  }

  end(payment: SimulatedPayment, status: "expired" | "declined"): void {
    const tabby = status === "expired" ? "EXPIRED" : "REJECTED";
    payment.status = payment.provider === "tabby" ? tabby : status;
  }

  count(pattern: RegExp): number {
    return this.calls.filter((call) => pattern.test(`${call.method} ${call.url}`)).length;
  }

  readonly fetch: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const method = init?.method ?? "GET";
    this.calls.push({ method, url });
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as JsonBody) : {};
    const reply = this.route(`${method} ${new URL(url).pathname}`, body);
    if (this.lost !== null && this.lost.left > 0 && this.lost.pattern.test(`${method} ${url}`)) {
      this.lost.left -= 1;
      return Promise.reject(new TypeError("simulated lost reply"));
    }
    return Promise.resolve(reply);
  };

  private route(target: string, body: JsonBody): Response {
    if (target === "POST /api/v2/checkout") return this.openTabby(body);
    if (target === "POST /checkout") return this.openTamara(body);
    const id = /\/(?:payments|orders)\/([^/]+)/u.exec(target)?.[1] ?? "";
    const payment = this.payments.get(id);
    if (payment === undefined) return Response.json({}, { status: NOT_FOUND });
    if (target.endsWith("/captures")) return this.capture(payment, body.amount ?? "");
    if (target.endsWith("/authorise")) return this.authorise(payment);
    return this.readPayment(payment);
  }

  private readPayment(payment: SimulatedPayment): Response {
    if (this.rejectReads !== null) return Response.json({}, { status: this.rejectReads });
    return Response.json(payment.provider === "tabby" ? tabbyJson(payment) : tamaraJson(payment));
  }

  private add(provider: "tabby" | "tamara", reference: string, amount: string | number) {
    const status = provider === "tabby" ? "CREATED" : "new";
    const payment: SimulatedPayment = {
      ...{ provider, id: randomUUID(), reference, amount, status },
      ...{ captured: 0, captures: [], refunds: [], isTest: true },
    };
    this.payments.set(payment.id, payment);
    return payment;
  }

  private openTabby(body: JsonBody): Response {
    const { payment } = body;
    const opened = this.add("tabby", payment?.order.reference_id ?? "", payment?.amount ?? "");
    const web_url = `https://checkout.tabby.example/${opened.id}`;
    return Response.json({
      id: randomUUID(),
      payment: { id: opened.id },
      configuration: { available_products: { installments: [{ web_url }] } },
    });
  }

  private openTamara(body: JsonBody): Response {
    const amount = body.total_amount?.amount ?? 0;
    const opened = this.add("tamara", body.order_reference_id ?? "", amount);
    const checkout_url = `https://checkout.tamara.example/${opened.id}`;
    return Response.json({ order_id: opened.id, checkout_url });
  }

  private capture(payment: SimulatedPayment, amount: string): Response {
    if (payment.status !== "AUTHORIZED") return Response.json({}, { status: CONFLICT });
    payment.captures.push({ amount });
    payment.captured += 1;
    payment.status = "CLOSED";
    return Response.json(tabbyJson(payment));
  }

  private authorise(payment: SimulatedPayment): Response {
    if (this.tamaraRace !== null && payment.status === "approved") {
      payment.status = this.tamaraRace.status;
      payment.captured += 1;
      return Response.json({}, { status: this.tamaraRace.reply });
    }
    if (payment.status !== "approved") return Response.json({}, { status: CONFLICT });
    payment.status = "authorised";
    payment.captured += 1;
    return Response.json(tamaraJson(payment));
  }
}
