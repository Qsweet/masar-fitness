import type { AdminBooking, AdminSlotDetail } from "@masar/db";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";

vi.mock("@/server/admin/actions/services-bookings", () => ({
  cancelBookingAction: vi.fn(),
  markAttendanceAction: vi.fn(),
}));

const { SlotBookings } = await import("./slot-bookings");
const dictionary = getAdminDictionary();
const { states, order } = dictionary.serviceDesk.bookings.mail;
const startsAt = new Date("2027-01-11T13:00:00Z");

function html(email: AdminBooking["email"], mailConfigured = true): string {
  const booking: AdminBooking = {
    id: "b1",
    orderId: "o1",
    customerName: "عميل اختبار",
    customerPhoneE164: "+966500000001",
    status: "cancelled",
    email,
  };
  const slot: AdminSlotDetail = {
    id: "s1",
    category: "swimming",
    startsAt,
    endsAt: startsAt,
    capacity: 1,
    bookedCount: 0,
    open: false,
    coach: { id: "c1", name: { ar: "مدرب", en: "Coach" } },
    bookings: [booking],
  };
  const back = { name: "slotId", value: "s1" } as const;
  const props = { slot, now: startsAt, role: "owner", mailConfigured, dictionary, back } as const;
  return renderToStaticMarkup(createElement(SlotBookings, props));
}

describe("رسالة الإلغاء بجانب اسم العميل", () => {
  it.each(["failed", "no_email", "possibly_delivered", "retrying"] as const)(
    "%s: يعرف الموظف أن يتصل، ومعه رابط الطلب",
    (state) => {
      expect(html(state)).toContain(states[state]);
      expect(html(state)).toContain(order);
    },
  );

  it("وصلت: لا اتصال", () => {
    expect(html("sent")).toContain(states.sent);
    expect(html("sent")).not.toContain(order);
  });

  it("البريد غير مضبوط: لم تُرسل، لا «قيد الإرسال»", () => {
    expect(html("pending")).toContain(states.pending);
    expect(html("pending", false)).toContain(states.not_configured);
    expect(html("pending", false)).not.toContain(states.pending);
  });

  it("حجز بلا رسالة: لا سطر", () => {
    expect(html(null)).not.toContain("cancellation-mail");
  });
});
