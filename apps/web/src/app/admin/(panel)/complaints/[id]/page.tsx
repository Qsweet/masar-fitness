import { listComplaintAssignees, type ComplaintDetail } from "@masar/db";
import { DEPARTMENT_OF_CATEGORY, displaySaudiPhone, isComplaintOverdue } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PriorityBadge, StatusBadge } from "@/components/admin/complaints/complaint-badges";
import { ComplaintForms } from "@/components/admin/complaints/complaint-forms";
import { ComplaintNotes } from "@/components/admin/complaints/complaint-notes";
import styles from "@/components/admin/complaints/complaints.module.css";
import {
  Card,
  CardGrid,
  DetailLayout,
  Facts,
  Ltr,
  Notice,
  noticeText,
  PageHeader,
} from "@/components/admin/ui/kit";
import { FALLBACK_TIMEZONE } from "@/config/admin";
import { COMPLAINT_ADMIN_ROUTES } from "@/config/admin-complaints";
import { getAdminDictionary, lookup, type AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { staffClub } from "@/server/admin/club";
import { openComplaintForStaff } from "@/server/admin/complaints/desk";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { requireComplaints } from "@/server/complaints/flag";
import { getDb } from "@/server/db";

/** بلا الرقم المرجعي في عنوان النافذة: يبقى في سجل المتصفح. */
export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().complaints.detail.crumb };
}

interface ViewProps {
  readonly complaint: ComplaintDetail;
  readonly text: AdminDictionary["complaints"];
  readonly timeZone: string;
}

function StateFacts({ complaint, text, timeZone, now }: ViewProps & { readonly now: Date }) {
  const { detail } = text;
  const { status, priority, category, firstRespondedAt } = complaint;
  const overdue = isComplaintOverdue(complaint, now);
  return (
    <Card title={detail.facts}>
      <Facts
        items={[
          [
            detail.status,
            <StatusBadge key="status" status={status} overdue={overdue} text={text} />,
          ],
          [detail.priority, <PriorityBadge key="priority" priority={priority} text={text} />],
          [detail.category, text.categories[category]],
          [detail.department, text.departments[DEPARTMENT_OF_CATEGORY[category]]],
          [detail.assignee, complaint.assigneeName ?? text.unassigned],
          [detail.createdAt, formatDateTime(complaint.createdAt, timeZone)],
          [detail.statusChangedAt, formatDateTime(complaint.statusChangedAt, timeZone)],
          [
            detail.firstResponse,
            firstRespondedAt === null
              ? detail.notResponded
              : formatDateTime(firstRespondedAt, timeZone),
          ],
        ]}
      />
    </Card>
  );
}

function ContactFacts({ complaint, text }: Omit<ViewProps, "timeZone">) {
  const { detail } = text;
  const { email, relatedNumber, locale } = complaint;
  return (
    <Card title={detail.contact}>
      <Facts
        items={[
          [detail.name, <bdi key="name">{complaint.name}</bdi>],
          [detail.mobile, <Ltr key="mobile">{displaySaudiPhone(complaint.mobile)}</Ltr>],
          [detail.email, email === null ? detail.none : <Ltr key="email">{email}</Ltr>],
          [
            detail.relatedNumber,
            relatedNumber === null ? detail.none : <Ltr key="related">{relatedNumber}</Ltr>,
          ],
          [detail.locale, lookup(detail.locales, locale, locale)],
        ]}
      />
    </Card>
  );
}

/** الشكوى كاملة (القرار 185): فتحها سطر تدقيق، وأفعالها كلها مدقَّقة. */
export default async function ComplaintPage(props: PageProps<"/admin/complaints/[id]">) {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const now = new Date();
  const complaint = isUuid(id) ? await openComplaintForStaff(context, id, now) : null;
  if (complaint === null) {
    notFound();
  }
  const [assignees, club] = await Promise.all([
    listComplaintAssignees(getDb(), context.staff.clubId),
    staffClub(context.staff.clubId),
  ]);
  const dictionary = getAdminDictionary();
  const text = dictionary.complaints;
  const view = { complaint, text, timeZone: club?.timezone ?? FALLBACK_TIMEZONE };
  return (
    <>
      <PageHeader
        back={{ href: COMPLAINT_ADMIN_ROUTES.list, label: text.detail.back }}
        title={fill(text.detail.title, { reference: complaint.reference })}
      />
      <Notice text={noticeText(query.done, dictionary)} />
      <DetailLayout
        main={
          <>
            <Card title={text.detail.text}>
              <p className={styles.text} dir="auto" data-testid="complaint-text">
                {complaint.description}
              </p>
            </Card>
            <CardGrid>
              <ComplaintForms complaint={complaint} assignees={assignees} dictionary={dictionary} />
            </CardGrid>
            <ComplaintNotes
              complaint={complaint}
              dictionary={dictionary}
              timeZone={view.timeZone}
            />
          </>
        }
        aside={
          <>
            <StateFacts {...view} now={now} />
            <ContactFacts {...view} />
          </>
        }
      />
    </>
  );
}
