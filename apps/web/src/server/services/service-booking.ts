import "server-only";
import { bookServiceSlot, cancelServiceBooking, type BookedSlot } from "@masar/db";
import { DomainError, err, type Result } from "@masar/domain";
import { guardCheckout } from "../checkout/failure";
import { getDb } from "../db";
import { isServicesEnabled } from "./flag";

/**
 * حجز العميل وإلغاؤه (القرار 173) خلف علم الخدمات. `customerId` يأتي من جلسة عميل تحقق جواله برمز، لا من
 * حقل في نموذج: الحق والحجز يُبحث عنهما لصاحبهما وحده.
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
  return guardCheckout("services.booking_failed", () =>
    bookServiceSlot(getDb(), {
      clubId: request.clubId,
      entitlementId: request.entitlementId,
      slotId: request.slotId,
      by: { kind: "customer", customerId: request.customerId },
      now: new Date(),
    }),
  );
}

/** إلغاء العميل: قبل الموعد بمهلة النادي؛ وبلا مهلة محسومة يُرفض (`booking.cancel_policy_undecided`). */
export async function cancelBookingForCustomer(
  request: CustomerBookingRequest & { readonly bookingId: string },
): Promise<Result<{ replayed: boolean }, DomainError>> {
  if (!isServicesEnabled()) {
    return closed();
  }
  return guardCheckout("services.booking_cancel_failed", () =>
    cancelServiceBooking(getDb(), {
      clubId: request.clubId,
      bookingId: request.bookingId,
      by: { kind: "customer", customerId: request.customerId },
      now: new Date(),
    }),
  );
}
