"use server";

import { notFound, redirect } from "next/navigation";
import { bookingHref, bookingPath, bookingProblem } from "@/config/service-booking";
import { isLocale } from "@/i18n/locales";
import { isUuid } from "../admin/form";
import { allowServiceBooking, requestIp } from "../checkout/throttle";
import { requireServices } from "./flag";
import { bookMySlot, serviceAccess } from "./my-services";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * تأكيد حجز موعد (القرار 181). الترتيب: العلم (404 بلا أي قراءة)، ثم شكل الحقول، ثم حد العنوان، ثم إثبات
 * صاحب الحق (رمز الطلب أو جلسته)، ثم الحجز. النتيجة تعود في الرابط رمزًا من قائمة مغلقة أو رقم الحجز،
 * وتحديث الصفحة لا يحجز مرة ثانية.
 */
export async function bookSlotAction(formData: FormData): Promise<void> {
  requireServices();
  const locale = field(formData, "locale");
  const entitlementId = field(formData, "service");
  const slotId = field(formData, "slot");
  if (!isLocale(locale) || !isUuid(entitlementId) || !isUuid(slotId)) {
    notFound();
  }
  const token = field(formData, "token") || null;
  const path = bookingPath(token, locale);
  const back = { service: entitlementId, day: field(formData, "day") };
  if (!allowServiceBooking(await requestIp())) {
    redirect(bookingHref(path, { ...back, problem: "throttled" }));
  }
  const access = await serviceAccess(token);
  if (access === null) {
    // انتهت الجلسة بين العرض والتأكيد: صفحة الحساب تطلب الدخول من جديد
    redirect(path);
  }
  const booked = await bookMySlot(access, { entitlementId, slotId });
  redirect(
    bookingHref(
      path,
      booked.ok
        ? { service: entitlementId, booked: booked.value.bookingId }
        : { ...back, problem: bookingProblem(booked.error.reason) },
    ),
  );
}
