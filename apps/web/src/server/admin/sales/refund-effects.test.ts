import { money, plainDate } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { refundEffects, type RefundFacts, type RefundService } from "./refund-effects";

const text = getAdminDictionary().sales.orders.refund;
const FACTS = {
  order: { timeZone: "Asia/Riyadh" },
  payment: {
    provider: "moyasar",
    providerPaymentId: "p",
    amount: money(100),
    paidAt: new Date("2026-06-15T21:30:00Z"),
  },
  membership: null,
  digital: null,
} as const satisfies RefundFacts;
const membership = (refund: object) =>
  ({ ...FACTS, membership: { refund } }) as unknown as RefundFacts;
const paidOn = text.paidOn.replace("{date}", "16 يونيو 2026");

describe("refundEffects", () => {
  it("اشتراك يتوقف ويعود سابقه: آخر أيام السابق مشمولة، وتنبيه نادارو ويوم الدفع بتوقيت النادي", () => {
    const facts = membership({
      own: "stops",
      returnsUntil: plainDate(2026, 7, 16),
      waitingStarts: false,
    });
    expect(refundEffects(facts, null, text)).toEqual([
      ...text.consequences,
      text.membership.stops,
      text.returns.replace("{date}", "15 يوليو 2026"),
      text.crm,
      paidOn,
    ]);
  });

  it("آخر ينتظر: يُذكر أن مدته تبدأ", () => {
    const facts = membership({
      own: "never_starts",
      returnsUntil: null,
      waitingStarts: true,
      heldShowsActive: true,
    });
    expect(refundEffects(facts, null, text)).toEqual(
      expect.arrayContaining([
        text.membership.never_starts,
        text.waitingStarts,
        text.heldShowsActive,
      ]),
    );
  });

  it("خدمة: حجوزاتها وما استُعمل منها بالعدد", () => {
    const service: RefundService = { state: "active", sessionsReserved: 2, sessionsUsed: 3 };
    expect(refundEffects(FACTS, service, text)).toEqual([
      ...text.consequences,
      text.service.closes,
      text.service.bookings.replace("{count}", "2"),
      text.service.used.replace("{count}", "3"),
      paidOn,
    ]);
    const closed = refundEffects(FACTS, { ...service, state: "closed" }, text);
    expect(closed).toContain(text.service.alreadyClosed);
    expect(closed).not.toContain(text.service.closes);
  });

  it("يلا ستارت: آخر لحظة قبل النهاية، ولا ذكر لنادارو", () => {
    const digital = { open: true, endsAt: new Date("2026-07-15T21:00:00Z") };
    const lines = refundEffects({ ...FACTS, digital }, null, text);
    expect(lines).toContain(text.digital.open.replace("{date}", "15 يوليو 2026"));
    expect(lines).not.toContain(text.crm);
    const closed = { ...FACTS, digital: { ...digital, open: false } } as RefundFacts;
    expect(refundEffects(closed, null, text)).toContain(text.digital.closed);
  });
});
