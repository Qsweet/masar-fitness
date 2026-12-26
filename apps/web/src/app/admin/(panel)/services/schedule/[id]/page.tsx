import {
  getServiceSlot,
  listBookableCustomers,
  listServiceCoaches,
  type AdminSlotDetail,
  type BookableCustomer,
} from "@masar/db";
import { hasPermission, SERVICE_TIME_ZONE } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/admin-form";
import { SlotBookings } from "@/components/admin/services/slot-bookings";
import styles from "@/components/admin/services/services.module.css";
import { SelectField } from "@/components/admin/ui/fields";
import {
  ButtonLink,
  Card,
  DetailLayout,
  Facts,
  Notice,
  noticeText,
  PageHeader,
} from "@/components/admin/ui/kit";
import { serviceSlotCancelPath, serviceWeekPath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { bookForCustomerAction } from "@/server/admin/actions/services-bookings";
import { replaceSlotCoachAction } from "@/server/admin/actions/services-schedule";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { maskedPhone, seatsText, slotTime } from "@/server/admin/services/schedule-view";
import { clubDay } from "@/server/admin/services/time-fields";
import { getDb } from "@/server/db";
import { cancellationMailConfigured } from "@/server/services/cancellation-mail";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.crumbs.slot };
}

interface ViewProps {
  readonly slot: AdminSlotDetail;
  readonly dictionary: AdminDictionary;
}

function SlotFacts({ slot, now, dictionary }: ViewProps & { readonly now: Date }) {
  const { slot: text, schedule } = dictionary.serviceDesk;
  const running = slot.startsAt <= now ? text.started : text.open;
  return (
    <Card title={text.facts.title}>
      <Facts
        items={[
          [text.facts.coach, slot.coach.name.ar],
          [text.facts.starts, slotTime(slot)],
          [text.facts.ends, slotTime({ startsAt: slot.endsAt })],
          [text.facts.seats, seatsText(slot, schedule)],
          [text.facts.state, slot.open ? running : schedule.cancelled],
        ]}
      />
    </Card>
  );
}

async function ReplaceCoach({ slot, dictionary, clubId }: ViewProps & { readonly clubId: string }) {
  const text = dictionary.serviceDesk.slot;
  const others = (await listServiceCoaches(getDb(), clubId)).filter(
    (coach) => coach.active && coach.category === slot.category && coach.id !== slot.coach.id,
  );
  return (
    <Card title={text.replaceTitle} description={text.replaceLead}>
      {others.length === 0 ? (
        <p className={styles.note}>{text.noReplacement}</p>
      ) : (
        <AdminForm
          action={replaceSlotCoachAction}
          labels={{ submit: text.replaceSubmit, errors: dictionary.errors }}
          variant="secondary"
          inline
        >
          <input type="hidden" name="slotId" value={slot.id} />
          <SelectField
            id="replace-coach"
            name="coachId"
            label={text.replaceField}
            options={[
              { value: "", label: dictionary.serviceDesk.schedule.form.chooseCoach },
              ...others.map((coach) => ({ value: coach.id, label: coach.name.ar })),
            ]}
          />
        </AdminForm>
      )}
    </Card>
  );
}

function customerLabel(
  customer: BookableCustomer,
  text: AdminDictionary["serviceDesk"]["slot"],
): string {
  const { sessionsRemaining } = customer;
  return fill(sessionsRemaining === null ? text.customerPeriod : text.customerSessions, {
    name: customer.customerName,
    phone: maskedPhone(customer.customerPhoneE164),
    remaining: formatNumber(sessionsRemaining ?? 0),
    until: formatDay(customer.validUntil, SERVICE_TIME_ZONE),
  });
}

async function BookForCustomer({
  slot,
  dictionary,
  clubId,
  now,
}: ViewProps & { readonly clubId: string; readonly now: Date }) {
  const text = dictionary.serviceDesk.slot;
  const customers = await listBookableCustomers(getDb(), { clubId, slotId: slot.id, now });
  return (
    <Card title={text.bookTitle} description={text.bookLead}>
      {customers.length === 0 ? (
        <p className={styles.note}>{text.noCustomers}</p>
      ) : (
        <AdminForm
          action={bookForCustomerAction}
          labels={{ submit: text.bookSubmit, errors: dictionary.errors }}
          inline
        >
          <input type="hidden" name="slotId" value={slot.id} />
          <SelectField
            id="book-customer"
            name="entitlementId"
            label={text.bookField}
            options={[
              { value: "", label: text.chooseCustomer },
              ...customers.map((customer) => ({
                value: customer.entitlementId,
                label: customerLabel(customer, text),
              })),
            ]}
          />
        </AdminForm>
      )}
    </Card>
  );
}

/** الموعد: حاله، ومن حجزه، وحجز الموظف لعميل، وتبديل المدرب، والإلغاء (القرار 179). */
export default async function ServiceSlotPage(props: PageProps<"/admin/services/schedule/[id]">) {
  const { staff } = await requireStaff("services.read");
  requireServices();
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const slot = isUuid(id) ? await getServiceSlot(getDb(), staff.clubId, id) : null;
  if (slot === null) {
    notFound();
  }
  const now = new Date();
  const dictionary = getAdminDictionary();
  const text = dictionary.serviceDesk.slot;
  const view = { slot, dictionary, clubId: staff.clubId };
  const changeable = slot.open && slot.startsAt > now;
  const manages = changeable && hasPermission(staff.role, "services.manage");
  const category = dictionary.services.categories[slot.category];
  return (
    <>
      <PageHeader
        back={{ href: serviceWeekPath(clubDay(slot.startsAt)), label: text.back }}
        title={fill(text.title, { category, time: slotTime(slot) })}
      >
        {manages ? (
          <ButtonLink href={serviceSlotCancelPath(slot.id)} variant="danger">
            {text.cancel}
          </ButtonLink>
        ) : null}
      </PageHeader>
      <Notice text={noticeText(query.done, dictionary)} />
      <DetailLayout
        main={
          <>
            <Card title={dictionary.serviceDesk.bookings.title}>
              <SlotBookings
                slot={slot}
                now={now}
                role={staff.role}
                mailConfigured={cancellationMailConfigured()}
                dictionary={dictionary}
                back={{ name: "slotId", value: slot.id }}
              />
            </Card>
            {changeable && hasPermission(staff.role, "services.book") ? (
              <BookForCustomer {...view} now={now} />
            ) : null}
          </>
        }
        aside={
          <>
            <SlotFacts slot={slot} now={now} dictionary={dictionary} />
            {manages ? <ReplaceCoach {...view} /> : null}
          </>
        }
      />
    </>
  );
}
