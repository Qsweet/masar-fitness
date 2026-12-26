import type { Db } from "../client";
import { createOrder, markOrderPaid } from "../commerce";
import { TEST_NOW } from "./commerce-constants";
import { orderInput, testBuyer, testPhone, unwrap } from "./commerce-orders";
import type { ApprovedDigitalProgram } from "./digital-fixtures";

export const DIGITAL_TEST_PRICE = 49_900;
const DAY = 86_400_000;
const FIRST_PHONE = 40_000;

/** لحظة بعد يوم الشراء الأول بهذا العدد من الأيام. */
export const digitalDay = (days: number, ms = 0) => new Date(TEST_NOW.getTime() + days * DAY + ms);

export interface DigitalPurchase {
  readonly offer: ApprovedDigitalProgram;
  readonly email: string;
  readonly paidDay: number;
  /** حساب من اشترى بجلسته الموثّقة. */
  readonly accountOrderId?: string;
}

/** مشتريات يلا ستارت بأوقات دفع محددة، لاختبارات الحساب المجدَّد. */
export function digitalPurchases(getDb: () => Db) {
  let phone = FIRST_PHONE;
  async function order({ offer, email, paidDay, accountOrderId }: DigitalPurchase) {
    phone += 1;
    const input = orderInput(offer.program.slug, DIGITAL_TEST_PRICE, {
      buyer: testBuyer(testPhone(phone)),
      digital: { ...offer.checkout, email, ...(accountOrderId ? { accountOrderId } : {}) },
      now: digitalDay(paidDay),
    });
    return unwrap(await createOrder(getDb(), input)).orderId;
  }
  const settle = (orderId: string, paidDay: number, db = getDb()) =>
    markOrderPaid(db, {
      orderId,
      payment: {
        provider: "test",
        providerPaymentId: orderId,
        amountMinor: DIGITAL_TEST_PRICE,
        currency: "SAR",
      },
      now: digitalDay(paidDay),
      actor: "provider",
    });
  async function buy(purchase: DigitalPurchase): Promise<string> {
    const orderId = await order(purchase);
    unwrap(await settle(orderId, purchase.paidDay));
    return orderId;
  }
  return { order, settle, buy };
}
