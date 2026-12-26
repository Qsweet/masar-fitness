import { getRehabLicence, listStaff, loadVenueRules, type RehabLicence } from "@masar/db";
import {
  hasPermission,
  SERVICE_CATEGORIES,
  SERVICE_TIME_ZONE,
  type MinuteWindow,
  type ServiceCategory,
  type StaffRole,
} from "@masar/domain";
import type { Metadata } from "next";
import { AdminForm } from "@/components/admin/admin-form";
import styles from "@/components/admin/services/services.module.css";
import { CheckboxField, FieldRow, TextField } from "@/components/admin/ui/fields";
import { Alert, Card, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import {
  confirmRehabLicenceAction,
  saveLessonWindowAction,
} from "@/server/admin/actions/services-settings";
import { requireStaff } from "@/server/admin/guard";
import { timeText } from "@/server/admin/services/time-fields";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";
import { publishedFacilityHours } from "@/server/services/sale-gate";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().serviceDesk.settings.title };
}

function WindowCard({
  category,
  window,
  dictionary,
}: {
  readonly category: ServiceCategory;
  readonly window: MinuteWindow;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.serviceDesk.settings;
  return (
    <Card title={dictionary.services.categories[category]} description={text.hoursLead}>
      <AdminForm
        action={saveLessonWindowAction}
        labels={{ submit: text.save, errors: dictionary.errors }}
        variant="secondary"
        inline
      >
        <input type="hidden" name="category" value={category} />
        <FieldRow>
          <TextField
            id={`${category}-from`}
            name="from"
            type="time"
            label={text.from}
            defaultValue={timeText(window.startMinute)}
          />
          <TextField
            id={`${category}-to`}
            name="to"
            type="time"
            label={text.to}
            hint={text.toHint}
            defaultValue={timeText(window.endMinute)}
          />
        </FieldRow>
      </AdminForm>
    </Card>
  );
}

function LicenceForm({
  confirmed,
  dictionary,
}: {
  readonly confirmed: boolean;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.serviceDesk.settings;
  const { errors } = dictionary;
  return confirmed ? (
    <AdminForm
      action={confirmRehabLicenceAction}
      labels={{ submit: text.licenceWithdraw, errors }}
      variant="danger"
      inline
    >
      <input type="hidden" name="withdraw" value="yes" />
    </AdminForm>
  ) : (
    <AdminForm
      action={confirmRehabLicenceAction}
      labels={{ submit: text.licenceConfirm, errors }}
      inline
    >
      <CheckboxField id="licence" name="statement" value="yes" label={text.licenceStatement} />
    </AdminForm>
  );
}

/** الترخيص: حاله لمن يفتح الصفحة، وتأكيده أو سحبه للمالك وحده (الإجراء يفحص الدور ثانية). */
function LicenceCard({
  licence,
  confirmedBy,
  role,
  dictionary,
}: {
  readonly licence: RehabLicence | null;
  readonly confirmedBy: string;
  readonly role: StaffRole;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.serviceDesk.settings;
  return (
    <Card title={text.licenceTitle} description={text.licenceLead}>
      <div className={styles.stack}>
        <Alert tone={licence === null ? "info" : "success"}>
          {licence === null
            ? text.licenceMissing
            : fill(text.licenceDone, {
                name: confirmedBy,
                date: formatDateTime(licence.confirmedAt, SERVICE_TIME_ZONE),
              })}
        </Alert>
        {hasPermission(role, "services.licence") ? (
          <LicenceForm confirmed={licence !== null} dictionary={dictionary} />
        ) : (
          <p className={styles.note}>{text.licenceOwnerOnly}</p>
        )}
      </div>
    </Card>
  );
}

export default async function ServiceSettingsPage(props: PageProps<"/admin/services/settings">) {
  const { staff } = await requireStaff("services.manage");
  requireServices();
  const db = getDb();
  const [query, rules, licence, members] = await Promise.all([
    props.searchParams,
    publishedFacilityHours().then((hours) => loadVenueRules(db, staff.clubId, hours)),
    getRehabLicence(db, staff.clubId),
    listStaff(db, staff.clubId),
  ]);
  const dictionary = getAdminDictionary();
  const text = dictionary.serviceDesk.settings;
  const owner = members.find((member) => member.id === licence?.confirmedBy);
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <Notice text={noticeText(query.done, dictionary)} />
      <div className={styles.stack}>
        {SERVICE_CATEGORIES.map((category) => (
          <WindowCard
            key={category}
            category={category}
            window={rules.lessonWindows[category]}
            dictionary={dictionary}
          />
        ))}
        <LicenceCard
          licence={licence}
          confirmedBy={owner?.displayName ?? dictionary.audit.unknownStaff}
          role={staff.role}
          dictionary={dictionary}
        />
      </div>
    </>
  );
}
