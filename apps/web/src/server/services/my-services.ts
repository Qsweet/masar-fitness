import "server-only";
import {
  bookServiceSlotOnce,
  findOrderService,
  listCustomerServices,
  listEntitlementSlots,
  type BookedSlot,
  type CustomerService,
  type EntitlementSlot,
  type OrderService,
  type ServiceAccess,
} from "@masar/db";
import type { DomainError, Result } from "@masar/domain";
import { readAuthenticatedCustomer } from "../account/session";
import { guardCheckout } from "../checkout/failure";
import { isPublicToken } from "../checkout/order-view";
import { getDb } from "../db";
import { isServicesEnabled } from "./flag";
import { publishedFacilityHours } from "./sale-gate";

/**
 * من يحجز (القرار 181). رمز صفحة الطلب يفتح جلسات طلبه وحده؛ وبلا رمز لا بد من جلسة عميل تحقق جوالها
 * برمز. لا معرّف عميل يُقبل من نموذج. null: العلم مغلق أو لا إثبات.
 */
export async function serviceAccess(token: string | null): Promise<ServiceAccess | null> {
  if (!isServicesEnabled()) {
    return null;
  }
  if (token !== null) {
    return isPublicToken(token) ? { kind: "order", publicToken: token } : null;
  }
  const auth = await readAuthenticatedCustomer();
  return auth === null ? null : { kind: "customer", customerId: auth.customerId };
}

export interface MyServices {
  readonly services: readonly CustomerService[];
  /** الحق المفتوح للحجز ومواعيده. */
  readonly open: { readonly id: string; readonly slots: readonly EntitlementSlot[] } | null;
}

/** الحق المختار في الرابط، أو الوحيد الساري حين لا اختيار. */
function openService(services: readonly CustomerService[], wanted: string | undefined) {
  const active = services.filter((service) => service.state === "active");
  const chosen = active.find((service) => service.id === wanted);
  return chosen ?? (active.length === 1 ? active[0] : undefined);
}

/** خدمات صاحب الإثبات ومواعيد المفتوح منها، أو null بلا خدمة. */
export async function getMyServices(
  access: ServiceAccess | null,
  wanted?: string,
): Promise<MyServices | null> {
  if (access === null) {
    return null;
  }
  return guardCheckout("services.read_failed", async () => {
    const db = getDb();
    const now = new Date();
    const services = await listCustomerServices(db, access, now);
    if (services.length === 0) {
      return null;
    }
    const open = openService(services, wanted);
    if (open === undefined) {
      return { services, open: null };
    }
    const facilityHours = await publishedFacilityHours();
    const query = { access, entitlementId: open.id, facilityHours, now };
    return { services, open: { id: open.id, slots: await listEntitlementSlots(db, query) } };
  });
}

/** خدمة الطلب لقواعدها في صفحته، وليُعرف هل هي خاصة فلا تصل أي منصة. تُقرأ ولو أُغلق العلم بعد البيع. */
export function getOrderService(orderId: string): Promise<OrderService | null> {
  return guardCheckout("services.order_read_failed", () => findOrderService(getDb(), orderId));
}

/** الحصة المؤكدة لا يلغيها العميل، فلا مسار إلغاء هنا: الإلغاء للموظف من اللوحة. */
export function bookMySlot(
  access: ServiceAccess,
  request: { readonly entitlementId: string; readonly slotId: string },
): Promise<Result<BookedSlot, DomainError>> {
  return guardCheckout("services.booking_failed", async () =>
    bookServiceSlotOnce(getDb(), {
      access,
      ...request,
      facilityHours: await publishedFacilityHours(),
      now: new Date(),
    }),
  );
}
