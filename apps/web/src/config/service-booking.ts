import { localizedPath, type Locale } from "@/i18n/locales";
import { orderPath } from "./payments";
import { ACCOUNT_PATH } from "./routes";

/** حجز مواعيد الخدمات (القرار 181): معاملات الرابط وحدود الحماية. لا سياسات عمل هنا. */

/** أقصى محاولات حجز من عنوان واحد في نافذة الشراء. */
export const MAX_SERVICE_BOOKINGS_PER_IP = 40;

/** موضع قسم الخدمات في الصفحة: الروابط والتحويل بعد الحجز يعودان إليه. */
export const SERVICES_ANCHOR = "services";

/** الحق المفتوح، والمدرب، واليوم، والموعد المطلوب تأكيده، والحجز الذي تم، وسبب التعذّر. */
export interface BookingQuery {
  readonly service?: string;
  readonly coach?: string;
  readonly day?: string;
  readonly slot?: string;
  readonly booked?: string;
  readonly problem?: string;
}

const QUERY_NAMES = ["service", "coach", "day", "slot", "booked", "problem"] as const;

export function parseBookingQuery(
  params: Readonly<Record<string, string | string[] | undefined>>,
): BookingQuery {
  return Object.fromEntries(
    QUERY_NAMES.flatMap((name) => {
      const value = params[name];
      return typeof value === "string" ? [[name, value]] : [];
    }),
  );
}

/** الصفحة التي يُحجز منها: «حسابي» بجلسة موثقة، أو صفحة الطلب برمزها. */
export function bookingPath(token: string | null, locale: Locale): string {
  return localizedPath(locale, token === null ? ACCOUNT_PATH : orderPath(token));
}

export function bookingHref(path: string, query: BookingQuery): string {
  const params = new URLSearchParams();
  for (const name of QUERY_NAMES) {
    const value = query[name];
    if (value !== undefined) {
      params.set(name, value);
    }
  }
  return `${path}?${params.toString()}#${SERVICES_ANCHOR}`;
}

/** ما يُقال للعميل عن سبب المنع. قائمة مغلقة: ما في الرابط لا يُعرض إلا إن كان منها. */
export const BOOKING_PROBLEMS = [
  "slot_full",
  "slot_started",
  "too_soon",
  "stale",
  "after_validity",
  "customer_overlap",
  "not_bookable",
  "no_sessions_left",
  "daily_limit",
  "weekly_limit",
  "makeup_only",
  "entitlement_expired",
  "payment_under_review",
  "throttled",
  "generic",
] as const;
export type BookingProblem = (typeof BOOKING_PROBLEMS)[number];

const STALE_REASONS: readonly string[] = [
  "booking.slot_not_open",
  "booking.outside_venue_hours",
  "booking.slot_not_found",
  "booking.category_mismatch",
];

export function parseBookingProblem(value: string | undefined): BookingProblem | null {
  return BOOKING_PROBLEMS.find((problem) => problem === value) ?? null;
}

/** سبب المجال ← الرسالة. ما لا رسالة له يأخذ العامة. */
export function bookingProblem(reason: string): BookingProblem {
  return STALE_REASONS.includes(reason)
    ? "stale"
    : (parseBookingProblem(reason.replace("booking.", "")) ?? "generic");
}
