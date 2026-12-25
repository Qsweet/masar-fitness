import { getSalesSettings } from "@masar/db";
import type { Metadata } from "next";
import { alignColumns, Cell, DataTable, TableCard } from "@/components/admin/ui/data-table";
import { Badge, EmptyState, Ltr, PageHeader } from "@/components/admin/ui/kit";
import { freezeStaffText } from "@/features/online/freeze-format";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import {
  listAdminDigitalEnrollments,
  type AdminEnrollmentRow,
} from "@/server/admin/online/queries";
import { getDb } from "@/server/db";

type Text = AdminDictionary["online"]["enrollments"];

const NUMERIC_COLUMNS = ["sessions", "sets"];
const EMPTY = "—";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().online.enrollments.title };
}

interface RowProps {
  readonly row: AdminEnrollmentRow;
  readonly text: Text;
  readonly now: Date;
  readonly timezone: string;
}

function EnrollmentRow({ row, text, now, timezone }: RowProps) {
  const { columns } = text;
  const sessions = fill(text.sessions, {
    done: formatNumber(row.completedSessions),
    total: formatNumber(row.totalSessions),
  });
  return (
    <tr>
      <Cell label={columns.email} strong>
        <Ltr>{row.email}</Ltr>
      </Cell>
      <Cell label={columns.program}>{row.programNameAr}</Cell>
      <Cell label={columns.survey}>
        <Badge tone={row.surveyCompleted ? "success" : "warning"}>
          {row.surveyCompleted ? text.surveyDone : text.surveyPending}
        </Badge>
      </Cell>
      <Cell label={columns.sessions} align="numeric">
        {sessions}
      </Cell>
      <Cell label={columns.sets} align="numeric">
        {formatNumber(row.loggedSets)}
      </Cell>
      <Cell label={columns.expires} muted nowrap>
        {row.expiresAt === null ? EMPTY : formatDay(row.expiresAt, timezone)}
      </Cell>
      <Cell label={columns.freeze} muted>
        {freezeStaffText(row.freeze, now)}
      </Cell>
    </tr>
  );
}

/** مشتركو يلا ستارت: حال الاستبيان والجلسات وتاريخ الانتهاء والتجميد لكل اشتراك. */
export default async function OnlineEnrollmentsPage() {
  const { staff } = await requireStaff("customers.read");
  const text = getAdminDictionary().online.enrollments;
  const now = new Date();
  const [rows, club] = await Promise.all([
    listAdminDigitalEnrollments(staff.clubId),
    getSalesSettings(getDb(), staff.clubId),
  ]);
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <TableCard>
        {rows.length === 0 ? (
          <EmptyState icon="members" title={text.empty.title} description={text.empty.lead} />
        ) : (
          <DataTable caption={text.title} columns={alignColumns(text.columns, NUMERIC_COLUMNS)}>
            {rows.map((row) => (
              <EnrollmentRow
                key={row.orderId}
                row={row}
                text={text}
                now={now}
                timezone={club.timezone}
              />
            ))}
          </DataTable>
        )}
      </TableCard>
    </>
  );
}
