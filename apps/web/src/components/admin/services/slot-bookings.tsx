import type { AdminBooking, AdminSlotDetail } from "@masar/db";
import { hasPermission, type BookingStatus, type StaffRole } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import {
  cancelBookingAction,
  markAttendanceAction,
} from "@/server/admin/actions/services-bookings";
import { maskedPhone } from "@/server/admin/services/schedule-view";
import { AdminForm } from "../admin-form";
import { Badge, Ltr, type Tone } from "../ui/kit";
import { Disclosure } from "../ui/section";
import styles from "./services.module.css";

const TONES: Readonly<Record<BookingStatus, Tone>> = {
  booked: "info",
  attended: "success",
  no_show: "warning",
  cancelled: "neutral",
};

interface ListProps {
  readonly slot: AdminSlotDetail;
  readonly now: Date;
  readonly role: StaffRole;
  readonly dictionary: AdminDictionary;
  /** إلى أين يعود الموظف بعد الإجراء: صفحة الموعد، أو يوم الحجوزات. */
  readonly back: { readonly name: "slotId" | "day"; readonly value: string };
}

function Attendance({ booking, back, dictionary }: ListProps & { readonly booking: AdminBooking }) {
  const text = dictionary.serviceDesk.bookings;
  const marks = [
    { mark: "attended", submit: text.attended },
    { mark: "no_show", submit: text.noShow },
  ].filter(({ mark }) => mark !== booking.status);
  return (
    <div className={styles.controls}>
      {marks.map(({ mark, submit }) => (
        <AdminForm
          key={mark}
          action={markAttendanceAction}
          labels={{ submit, errors: dictionary.errors }}
          variant={mark === "attended" ? "primary" : "secondary"}
          inline
        >
          <input type="hidden" name="bookingId" value={booking.id} />
          <input type="hidden" name="mark" value={mark} />
          <input type="hidden" name={back.name} value={back.value} />
        </AdminForm>
      ))}
    </div>
  );
}

function CancelBooking({
  booking,
  back,
  dictionary,
}: ListProps & { readonly booking: AdminBooking }) {
  const text = dictionary.serviceDesk.bookings;
  return (
    <Disclosure summary={text.cancelTitle}>
      <p className={styles.note}>{text.cancelLead}</p>
      <AdminForm
        action={cancelBookingAction}
        labels={{ submit: text.cancelSubmit, errors: dictionary.errors }}
        variant="danger"
        inline
      >
        <input type="hidden" name="bookingId" value={booking.id} />
        <input type="hidden" name={back.name} value={back.value} />
      </AdminForm>
    </Disclosure>
  );
}

function Booking({ booking, ...props }: ListProps & { readonly booking: AdminBooking }) {
  const { slot, now, role, dictionary } = props;
  const text = dictionary.serviceDesk.bookings;
  const canMark =
    booking.status !== "cancelled" && slot.startsAt <= now && hasPermission(role, "services.book");
  const canCancel = booking.status === "booked" && hasPermission(role, "services.manage");
  return (
    <li>
      <div className={styles.booking} role="group" aria-label={booking.customerName}>
        <div className={styles.bookingHead}>
          <span className={styles.person}>{booking.customerName}</span>
          <Ltr>{maskedPhone(booking.customerPhoneE164)}</Ltr>
          <Badge tone={TONES[booking.status]}>{text.status[booking.status]}</Badge>
        </div>
        {canMark ? <Attendance {...props} booking={booking} /> : null}
        {canCancel ? <CancelBooking {...props} booking={booking} /> : null}
      </div>
    </li>
  );
}

/** حجوزات موعد: حال كل حجز، والحضور بعد البداية، والإلغاء من النادي لمن يملكه. */
export function SlotBookings(props: ListProps) {
  const { slot, dictionary } = props;
  if (slot.bookings.length === 0) {
    return <p className={styles.note}>{dictionary.serviceDesk.bookings.nobody}</p>;
  }
  return (
    <ul className={styles.list}>
      {slot.bookings.map((booking) => (
        <Booking key={booking.id} {...props} booking={booking} />
      ))}
    </ul>
  );
}
