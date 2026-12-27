import { listSlotBookings } from "@masar/db";
import type { Metadata } from "next";
import { DayPicker } from "@/components/admin/services/day-picker";
import { SlotBookings } from "@/components/admin/services/slot-bookings";
import { FreeSlots } from "@/components/admin/services/slot-list";
import styles from "@/components/admin/services/services.module.css";
import {
  ButtonLink,
  Card,
  EmptyState,
  Notice,
  noticeText,
  PageHeader,
} from "@/components/admin/ui/kit";
import { SERVICE_ROUTES, serviceDayPath, serviceSlotPath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatCalendarDay } from "@/i18n/admin/format";
import { requireStaff } from "@/server/admin/guard";
import { clockText, foldFree, seatsText } from "@/server/admin/services/schedule-view";
import { addDays, clubDay, dayStart, parseDay } from "@/server/admin/services/time-fields";
import { getDb } from "@/server/db";
import { cancellationMailConfigured } from "@/server/services/cancellation-mail";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().serviceDesk.bookings.title };
}

function dayLinks(day: string, text: AdminDictionary["serviceDesk"]["bookings"]) {
  return [
    { label: text.previous, href: serviceDayPath(addDays(day, -1)) },
    { label: text.today, href: SERVICE_ROUTES.bookings },
    { label: text.next, href: serviceDayPath(addDays(day, 1)) },
  ];
}

/** حجوزات يوم، موعدًا موعدًا (القرار 179). */
export default async function ServiceBookingsPage(props: PageProps<"/admin/services/bookings">) {
  const { staff } = await requireStaff("services.read");
  requireServices();
  const query = await props.searchParams;
  const now = new Date();
  const day = parseDay(query.day) ?? clubDay(now);
  const slots = await listSlotBookings(getDb(), {
    clubId: staff.clubId,
    from: dayStart(day),
    until: dayStart(addDays(day, 1)),
  });
  const dictionary = getAdminDictionary();
  const { bookings: text, schedule } = dictionary.serviceDesk;
  const { shown, folded } = foldFree(slots);
  return (
    <>
      <PageHeader title={text.title} description={formatCalendarDay(day, true)} />
      <Notice text={noticeText(query.done, dictionary)} />
      <DayPicker
        label={text.nav}
        path={SERVICE_ROUTES.bookings}
        day={day}
        fieldLabel={text.dayField}
        submit={schedule.go}
        links={dayLinks(day, text)}
      />
      {slots.length === 0 ? (
        <EmptyState icon="calendar" title={text.empty} description={text.emptyLead} />
      ) : (
        <div className={styles.stack}>
          <p className={styles.note}>
            {shown.length === 0 ? schedule.noneBooked : text.noShowNote}
          </p>
          {shown.map((slot) => (
            <Card
              key={slot.id}
              title={`${clockText(slot.startsAt)}، ${dictionary.services.categories[slot.category]}`}
              description={`${slot.coach.name.ar}، ${slot.open ? seatsText(slot, schedule) : schedule.cancelled}`}
              action={<ButtonLink href={serviceSlotPath(slot.id)}>{text.open}</ButtonLink>}
            >
              <SlotBookings
                slot={slot}
                now={now}
                role={staff.role}
                mailConfigured={cancellationMailConfigured()}
                dictionary={dictionary}
                back={{ name: "day", value: day }}
              />
            </Card>
          ))}
          <FreeSlots slots={folded} dictionary={dictionary} />
        </div>
      )}
    </>
  );
}
