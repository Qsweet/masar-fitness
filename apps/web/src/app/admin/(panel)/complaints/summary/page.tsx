import type { ComplaintCount } from "@masar/db";
import { COMPLAINT_PERIODS, DEPARTMENT_OF_CATEGORY } from "@masar/domain";
import type { Metadata } from "next";
import { alignColumns, Cell, DataTable, TableCard } from "@/components/admin/ui/data-table";
import { PageHeader, Tabs } from "@/components/admin/ui/kit";
import { COMPLAINT_ADMIN_ROUTES } from "@/config/admin-complaints";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { complaintCountsForStaff } from "@/server/admin/complaints/desk";
import { parseComplaintPeriod } from "@/server/admin/complaints/query";
import { requireStaff } from "@/server/admin/guard";
import { requireComplaints } from "@/server/complaints/flag";

const NUMBERS = ["total", "open", "overdue", "unanswered"] as const;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().complaints.summary.title };
}

function sum(counts: readonly ComplaintCount[], key: (typeof NUMBERS)[number]): number {
  return counts.reduce((total, row) => total + row[key], 0);
}

type SummaryText = AdminDictionary["complaints"]["summary"];

function SumRow({
  counts,
  text,
}: {
  readonly counts: readonly ComplaintCount[];
  readonly text: SummaryText;
}) {
  const { columns } = text;
  return (
    <tr>
      <Cell label={columns.category} strong>
        {text.sum}
      </Cell>
      <Cell label={columns.department}>—</Cell>
      {NUMBERS.map((key) => (
        <Cell key={key} label={columns[key]} align="numeric" strong>
          {formatNumber(sum(counts, key))}
        </Cell>
      ))}
    </tr>
  );
}

/** أعداد الشكاوى حسب النوع والفترة (القرار 185): أعداد وحدها، بلا اسم ولا نص. */
export default async function ComplaintsSummaryPage(props: PageProps<"/admin/complaints/summary">) {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const text = getAdminDictionary().complaints;
  const { summary } = text;
  const period = parseComplaintPeriod(await props.searchParams);
  const counts = await complaintCountsForStaff(context, period, new Date());
  const { columns } = summary;
  return (
    <>
      <PageHeader
        back={{ href: COMPLAINT_ADMIN_ROUTES.list, label: text.detail.back }}
        title={summary.title}
        description={summary.lead}
      />
      <Tabs
        label={summary.periods}
        current={String(period)}
        tabs={COMPLAINT_PERIODS.map((days) => ({
          id: String(days),
          label: summary.period[days],
          href: `${COMPLAINT_ADMIN_ROUTES.summary}?days=${String(days)}`,
        }))}
      />
      <TableCard>
        <DataTable
          caption={summary.caption}
          columns={alignColumns(columns, NUMBERS)}
          testId="complaints-summary"
        >
          {counts.map((row) => (
            <tr key={row.category}>
              <Cell label={columns.category} strong>
                {text.categories[row.category]}
              </Cell>
              <Cell label={columns.department}>
                {text.departments[DEPARTMENT_OF_CATEGORY[row.category]]}
              </Cell>
              {NUMBERS.map((key) => (
                <Cell key={key} label={columns[key]} align="numeric">
                  {formatNumber(row[key])}
                </Cell>
              ))}
            </tr>
          ))}
          <SumRow counts={counts} text={summary} />
        </DataTable>
      </TableCard>
    </>
  );
}
