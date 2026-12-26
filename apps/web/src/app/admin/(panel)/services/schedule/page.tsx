import { listServiceSlots, type AdminSlot } from "@masar/db";
import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { DayPicker } from "@/components/admin/services/day-picker";
import styles from "@/components/admin/services/services.module.css";
import { Alert, Badge, ButtonLink, Card, PageHeader } from "@/components/admin/ui/kit";
import { SERVICE_ROUTES, serviceSlotPath, serviceWeekPath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatCalendarDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { clockText, isFull, seatsText, slotsByDay } from "@/server/admin/services/schedule-view";
import { readReport, type SlotReport } from "@/server/admin/services/slot-form";
import {
  addDays,
  clubDay,
  dayStart,
  parseDay,
  WEEK_DAYS,
  weekDays,
} from "@/server/admin/services/time-fields";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().serviceDesk.schedule.title };
}

function SlotBadge({
  slot,
  text,
}: {
  readonly slot: AdminSlot;
  readonly text: AdminDictionary["serviceDesk"]["schedule"];
}) {
  if (!slot.open) {
    return <Badge tone="danger">{text.cancelled}</Badge>;
  }
  return isFull(slot) ? <Badge tone="warning">{text.full}</Badge> : null;
}

function SlotRow({
  slot,
  dictionary,
}: {
  readonly slot: AdminSlot;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.serviceDesk.schedule;
  const time = clockText(slot.startsAt);
  return (
    <li className={styles.row}>
      <span className={styles.main}>
        <Link
          href={serviceSlotPath(slot.id)}
          prefetch={false}
          className={styles.name}
          aria-label={fill(text.openLabel, { time, coach: slot.coach.name.ar })}
        >
          {time}، {dictionary.services.categories[slot.category]}
        </Link>
        <span className={styles.note}>
          {slot.coach.name.ar}، {seatsText(slot, text)}
        </span>
      </span>
      <SlotBadge slot={slot} text={text} />
    </li>
  );
}

/** نتيجة الإضافة: كم موعدًا أُضيف، وأي أيام لم تُضف. */
function Report({
  report,
  text,
}: {
  readonly report: SlotReport;
  readonly text: AdminDictionary["serviceDesk"]["schedule"];
}) {
  const days = report.skipped.map((day) => formatCalendarDay(day)).join("، ");
  return (
    <>
      <Alert tone="success">{fill(text.created, { count: formatNumber(report.created) })}</Alert>
      {days === "" ? null : <Alert tone="warning">{fill(text.skipped, { days })}</Alert>}
    </>
  );
}

function weekLinks(first: string, text: AdminDictionary["serviceDesk"]["schedule"]) {
  return [
    { label: text.previous, href: serviceWeekPath(addDays(first, -WEEK_DAYS)) },
    { label: text.current, href: SERVICE_ROUTES.schedule },
    { label: text.next, href: serviceWeekPath(addDays(first, WEEK_DAYS)) },
  ];
}

/** جدول أسبوع كامل من الأحد (القرار 179). */
export default async function ServiceSchedulePage(props: PageProps<"/admin/services/schedule">) {
  const { staff } = await requireStaff("services.read");
  requireServices();
  const query = await props.searchParams;
  const day = parseDay(query.day) ?? clubDay(new Date());
  const days = weekDays(day);
  const [first = day] = days;
  const next = addDays(first, WEEK_DAYS);
  const slots = await listServiceSlots(getDb(), {
    clubId: staff.clubId,
    from: dayStart(first),
    until: dayStart(next),
  });
  const dictionary = getAdminDictionary();
  const text = dictionary.serviceDesk.schedule;
  const report = readReport(query.created, query.skipped);
  const range = {
    from: formatCalendarDay(first),
    to: formatCalendarDay(addDays(next, -1), true),
  };
  return (
    <>
      <PageHeader title={text.title} description={fill(text.week, range)}>
        {hasPermission(staff.role, "services.manage") ? (
          <ButtonLink href={SERVICE_ROUTES.slotsNew} variant="primary">
            {text.add}
          </ButtonLink>
        ) : null}
      </PageHeader>
      {report === null ? null : <Report report={report} text={text} />}
      <DayPicker
        label={text.weekNav}
        path={SERVICE_ROUTES.schedule}
        day={day}
        fieldLabel={text.pickDay}
        submit={text.go}
        links={weekLinks(first, text)}
      />
      <div className={styles.stack}>
        {slotsByDay(days, slots).map((group, weekday) => (
          <Card
            key={group.day}
            title={`${dictionary.services.days[weekday] ?? ""} ${formatCalendarDay(group.day)}`}
          >
            {group.slots.length === 0 ? (
              <p className={styles.note}>{text.emptyDay}</p>
            ) : (
              <ul className={styles.list}>
                {group.slots.map((slot) => (
                  <SlotRow key={slot.id} slot={slot} dictionary={dictionary} />
                ))}
              </ul>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
