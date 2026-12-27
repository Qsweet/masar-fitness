import { getCoachSchedule, getServiceCoach, type AdminCoach, type CoachSchedule } from "@masar/db";
import { AUTO_SLOT_DAYS, hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AutoSlotsForm } from "@/components/admin/services/auto-slots-form";
import { BookedOutside } from "@/components/admin/services/booked-outside";
import { CoachForm } from "@/components/admin/services/coach-form";
import { HoursForm } from "@/components/admin/services/hours-form";
import {
  Alert,
  Badge,
  Card,
  Facts,
  Notice,
  noticeText,
  PageHeader,
} from "@/components/admin/ui/kit";
import { SERVICE_ROUTES } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { autoSlotsValues, coachValues } from "@/server/admin/services/coach-form";
import { hoursValues, periodsOf, timeText } from "@/server/admin/services/time-fields";
import { assetOptions } from "@/server/admin/slider/slider-view";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";
import { publishedFacilityHours } from "@/server/services/sale-gate";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.crumbs.coach };
}

interface ViewProps {
  readonly coach: AdminCoach;
  readonly dictionary: AdminDictionary;
}

/** لمن يقرأ ولا يعدّل: الخدمة والساعات. */
function CoachFacts({ coach, dictionary }: ViewProps) {
  const { coaches, categories, days } = dictionary.services;
  return (
    <Card title={coaches.readOnlyHours}>
      <Facts
        items={[
          [coaches.form.category, categories[coach.category]],
          ...days.map((day, weekday): [string, string] => {
            const windows = coach.hours.filter((window) => window.weekday === weekday);
            const text = windows
              .map(({ startMinute, endMinute }) =>
                [
                  coaches.hours.from,
                  timeText(startMinute),
                  coaches.hours.to,
                  timeText(endMinute),
                ].join(" "),
              )
              .join("، ");
            return [day, text === "" ? coaches.noHours : text];
          }),
        ]}
      />
    </Card>
  );
}

interface FormsProps extends ViewProps {
  readonly clubId: string;
  readonly schedule: CoachSchedule;
}

async function CoachForms({ coach, dictionary, clubId, schedule }: FormsProps) {
  const { services, errors } = dictionary;
  const target = { id: coach.id, updatedAt: coach.updatedAt.toISOString() };
  const values = coachValues(coach);
  const autoValues = autoSlotsValues(coach);
  const { auto } = services.coaches;
  const count = formatNumber(schedule.upcomingAuto);
  const status = fill(auto.status, { count, days: formatNumber(AUTO_SLOT_DAYS) });
  return (
    <>
      <CoachForm
        // مفتاح كل نموذج قيمه: حفظ أحدهما لا يمحو ما كُتب في الآخر ولم يُحفظ
        key={JSON.stringify(values)}
        target={target}
        values={values}
        assets={await assetOptions(clubId)}
        dictionary={dictionary}
      />
      <HoursForm
        key={JSON.stringify(coach.hours)}
        target={target}
        periods={periodsOf(coach.hours)}
        values={hoursValues(coach.hours)}
        text={services.coaches.hours}
        days={services.days}
        errors={errors}
      />
      <AutoSlotsForm
        key={JSON.stringify(autoValues)}
        target={target}
        values={autoValues}
        text={auto}
        status={coach.autoSlots.enabled ? status : null}
        errors={errors}
      />
    </>
  );
}

/** حُفظ ولم تُحدَّث المواعيد: تنبيه لا خبر نجاح. */
const SLOTS_BEHIND: readonly unknown[] = [
  "service_slots_hours_unreadable",
  "service_slots_delayed",
];

function SavedNotice({
  done,
  text,
}: {
  readonly done: unknown;
  readonly text: string | undefined;
}) {
  return text !== undefined && SLOTS_BEHIND.includes(done) ? (
    <Alert tone="warning">{text}</Alert>
  ) : (
    <Notice text={text} />
  );
}

export default async function ServiceCoachPage(props: PageProps<"/admin/services/coaches/[id]">) {
  const { staff } = await requireStaff("services.read");
  requireServices();
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const coach = isUuid(id) ? await getServiceCoach(getDb(), staff.clubId, id) : null;
  if (coach === null) {
    notFound();
  }
  const schedule = await getCoachSchedule(getDb(), {
    clubId: staff.clubId,
    coachId: coach.id,
    facilityHours: await publishedFacilityHours(),
    now: new Date(),
  });
  const dictionary = getAdminDictionary();
  const text = dictionary.services.coaches;
  return (
    <>
      <PageHeader
        back={{ href: SERVICE_ROUTES.coaches, label: text.title }}
        title={coach.name.ar}
        badge={
          <Badge tone={coach.active ? "success" : "neutral"}>
            {coach.active ? text.active : text.inactive}
          </Badge>
        }
      />
      <SavedNotice done={query.done} text={noticeText(query.done, dictionary)} />
      <BookedOutside slots={schedule.bookedOutside} text={text.outside} />
      {hasPermission(staff.role, "services.manage") ? (
        <CoachForms
          coach={coach}
          dictionary={dictionary}
          clubId={staff.clubId}
          schedule={schedule}
        />
      ) : (
        <CoachFacts coach={coach} dictionary={dictionary} />
      )}
    </>
  );
}
