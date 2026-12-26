import "server-only";
import { bookServiceSlot, type BookedSlot } from "@masar/db";
import { DomainError, err, type Result } from "@masar/domain";
import { guardCheckout } from "../checkout/failure";
import { getDb } from "../db";
import { isServicesEnabled } from "./flag";
import { publishedFacilityHours } from "./sale-gate";

/**
 * حجز العميل (القراران 173 و174) خلف علم الخدمات. `customerId` يأتي من جلسة عميل تحقق جواله برمز، لا من
 * حقل في نموذج: الحق يُبحث عنه لصاحبه وحده. الحصة المؤكدة لا يلغيها العميل، فلا مسار إلغاء هنا: الإلغاء
 * للموظف من اللوحة (`cancelServiceBooking`).
 */
export interface CustomerBookingRequest {
  readonly clubId: string;
  readonly customerId: string;
}

function closed(): Result<never, DomainError> {
  return err(new DomainError("not_found", "services.closed"));
}

export async function bookSlotForCustomer(
  request: CustomerBookingRequest & { readonly entitlementId: string; readonly slotId: string },
): Promise<Result<BookedSlot, DomainError>> {
  if (!isServicesEnabled()) {
    return closed();
  }
  return guardCheckout("services.booking_failed", async () =>
    bookServiceSlot(getDb(), {
      clubId: request.clubId,
      entitlementId: request.entitlementId,
      slotId: request.slotId,
      by: { kind: "customer", customerId: request.customerId },
      facilityHours: await publishedFacilityHours(),
      now: new Date(),
    }),
  );
}
