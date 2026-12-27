import type { ComplaintRow } from "@masar/db";
import { DEPARTMENT_OF_CATEGORY, isComplaintOverdue } from "@masar/domain";
import type { Metadata } from "next";
import { PriorityBadge, StatusBadge } from "@/components/admin/complaints/complaint-badges";
import { ComplaintFilters } from "@/components/admin/complaints/complaint-filters";
import { Cell, DataTable, RowLink, TableCard } from "@/components/admin/ui/data-table";
import { ButtonLink, EmptyState, Ltr, PageHeader } from "@/components/admin/ui/kit";
import { Pagination } from "@/components/admin/ui/pagination";
import { FALLBACK_TIMEZONE } from "@/config/admin";
import {
  complaintAdminPath,
  COMPLAINT_ADMIN_ROUTES,
  COMPLAINTS_PAGE_SIZE,
} from "@/config/admin-complaints";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { staffClub } from "@/server/admin/club";
import { listComplaintsForStaff } from "@/server/admin/complaints/desk";
import {
  complaintsHref,
  parseComplaintsQuery,
  type ComplaintsFilter,
} from "@/server/admin/complaints/query";
import { requireStaff } from "@/server/admin/guard";
import { requireComplaints } from "@/server/complaints/flag";

type Text = AdminDictionary["complaints"];

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().complaints.title };
}

interface TableProps {
  readonly rows: readonly ComplaintRow[];
  readonly text: Text;
  readonly timeZone: string;
  readonly now: Date;
}

/** القائمة بلا نص الشكوى ولا جوال صاحبها: يظهران في صفحتها وحدها، ولكل فتح سطر تدقيق. */
function ComplaintsTable({ rows, text, timeZone, now }: TableProps) {
  const { columns } = text.list;
  return (
    <DataTable
      caption={text.list.caption}
      columns={Object.values(columns)}
      testId="complaints-table"
      wide
    >
      {rows.map((row) => (
        <tr key={row.id}>
          <Cell label={columns.createdAt} nowrap muted>
            {formatDateTime(row.createdAt, timeZone)}
          </Cell>
          <Cell label={columns.reference} nowrap strong>
            <RowLink
              href={complaintAdminPath(row.id)}
              label={fill(text.list.openLabel, { reference: row.reference })}
            >
              <Ltr>{row.reference}</Ltr>
            </RowLink>
          </Cell>
          <Cell label={columns.category}>{text.categories[row.category]}</Cell>
          <Cell label={columns.name}>
            <bdi>{row.name}</bdi>
          </Cell>
          <Cell label={columns.status}>
            <StatusBadge status={row.status} overdue={isComplaintOverdue(row, now)} text={text} />
          </Cell>
          <Cell label={columns.priority}>
            <PriorityBadge priority={row.priority} text={text} />
          </Cell>
          <Cell label={columns.department}>
            {text.departments[DEPARTMENT_OF_CATEGORY[row.category]]}
          </Cell>
          <Cell label={columns.assignee}>{row.assigneeName ?? text.unassigned}</Cell>
        </tr>
      ))}
    </DataTable>
  );
}

function ComplaintsPagination({
  text,
  filter,
  shown,
  total,
}: {
  readonly text: Text["list"];
  readonly filter: ComplaintsFilter;
  readonly shown: number;
  readonly total: number;
}) {
  const { page } = filter;
  const from = shown === 0 ? 0 : (page - 1) * COMPLAINTS_PAGE_SIZE + 1;
  const more = page * COMPLAINTS_PAGE_SIZE < total;
  return (
    <Pagination
      label={text.pagination}
      range={fill(text.range, {
        from: formatNumber(from),
        to: formatNumber(shown === 0 ? 0 : from + shown - 1),
        total: formatNumber(total),
      })}
      previous={{ label: text.newer, href: page > 1 ? complaintsHref(filter, page - 1) : null }}
      next={{ label: text.older, href: more ? complaintsHref(filter, page + 1) : null }}
    />
  );
}

/** الشكاوى والاقتراحات (`/admin/complaints`، القرار 185): للمالك والمدير، و404 ما دام العلم مغلقًا. */
export default async function ComplaintsPage(props: PageProps<"/admin/complaints">) {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const text = getAdminDictionary().complaints;
  const filter = parseComplaintsQuery(await props.searchParams);
  const now = new Date();
  const [{ rows, total }, club] = await Promise.all([
    listComplaintsForStaff(context, filter, now),
    staffClub(context.staff.clubId),
  ]);
  const timeZone = club?.timezone ?? FALLBACK_TIMEZONE;
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        <ButtonLink href={COMPLAINT_ADMIN_ROUTES.summary}>{text.summary.link}</ButtonLink>
      </PageHeader>
      <TableCard
        toolbar={<ComplaintFilters filter={filter} text={text} />}
        footer={
          total === 0 ? undefined : (
            <ComplaintsPagination
              text={text.list}
              filter={filter}
              shown={rows.length}
              total={total}
            />
          )
        }
      >
        {rows.length === 0 ? (
          <EmptyState icon="chat" title={text.list.emptyTitle} description={text.list.emptyLead} />
        ) : (
          <ComplaintsTable rows={rows} text={text} timeZone={timeZone} now={now} />
        )}
      </TableCard>
    </>
  );
}
