import { money, type StaffRole } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { adminAr } from "@/i18n/admin/ar";
import type { EmpirePulseSnapshot } from "@/server/admin/overview/empire-pulse";
import { buildQueue } from "./decision-queue";

/** شريط «ما يحتاج قرارًا الآن»: لا عدد صفر، ولا رابط لمن لا يفتحه. */
const EMPTY: EmpirePulseSnapshot = {
  walletFloat: money(0),
  walletBonus: money(0),
  walletCount: 0,
  partnerSales: money(0),
  partnerRedeemedCount: 0,
  lowCodeOffersCount: 0,
  yallaStartActiveEnrollments: 0,
  yallaStartOpenCases: 0,
  expiringClub: 0,
  expiringOnline: 0,
  awaitingPaymentOrders: 0,
  openPaymentIncidentOrders: 0,
  walletTopupAlerts: 0,
};
const TEXT = adminAr.overview.pulse.queue;
const hrefs = (data: Partial<EmpirePulseSnapshot>, role: StaffRole) =>
  buildQueue({ ...EMPTY, ...data }, role, TEXT).map(({ href, count }) => [href, count]);

describe("buildQueue", () => {
  it("تنبيهات الشحن للمالك والمدير، برابط السجل مصفّى عليها وحدها", () => {
    const expected = [["/admin/audit?entity=wallet_account&actor=provider", 2]];
    expect(hrefs({ walletTopupAlerts: 2 }, "owner")).toEqual(expected);
    expect(hrefs({ walletTopupAlerts: 2 }, "manager")).toEqual(expected);
    expect(hrefs({ walletTopupAlerts: 2 }, "sales")).toEqual([]);
  });

  it("حوادث الدفع أول الشرائح لمن يغلقها وحده، برابط تبويبها", () => {
    const data = { openPaymentIncidentOrders: 3, walletTopupAlerts: 1 };
    expect(hrefs(data, "manager")[0]).toEqual(["/admin/sales/orders?tab=incidents", 3]);
    expect(hrefs(data, "sales")).toEqual([]);
  });

  it("بلا عدد لا شريحة، والتذاكر الصحية لمن يقرؤها", () => {
    expect(buildQueue(EMPTY, "owner", TEXT)).toEqual([]);
    expect(hrefs({ yallaStartOpenCases: 1 }, "sales")).toEqual([]);
    expect(hrefs({ yallaStartOpenCases: 1 }, "manager")).toEqual([["/admin/online/cases", 1]]);
  });

  it("رادار الانتهاء في الشريط لاشتراكات يلا ستارت وحدها، برابط مشتركيها", () => {
    expect(hrefs({ expiringClub: 3 }, "owner")).toEqual([]);
    expect(hrefs({ expiringOnline: 2 }, "owner")).toEqual([["/admin/online/enrollments", 2]]);
  });
});
