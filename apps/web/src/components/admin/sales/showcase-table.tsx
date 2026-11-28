import type { ShowcaseState } from "@masar/domain";
import { showcaseOfferPath } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import type { ShowcaseAdminRow } from "@/server/admin/sales/showcase-view";
import { Cell, DataTable, RowLink } from "../ui/data-table";
import { Badge, type Tone } from "../ui/kit";

type Labels = AdminDictionary["sales"]["showcase"];

const TONES: Readonly<Record<ShowcaseState, Tone>> = {
  hidden: "neutral",
  scheduled: "info",
  live: "success",
  ended: "neutral",
  not_applied: "warning",
};

export function ShowcaseStateBadge({ state, labels }: { state: ShowcaseState; labels: Labels }) {
  return <Badge tone={TONES[state]}>{labels.states[state]}</Badge>;
}

function windowText(row: ShowcaseAdminRow, labels: Labels, timezone: string): string {
  const { window } = row.record;
  if (row.record.content.promotionId !== null) {
    return labels.windowLinked;
  }
  if (window === null) {
    return "";
  }
  const from = formatDateTime(window.startsAt, timezone);
  return window.endsAt === null
    ? fill(labels.windowOpen, { from })
    : fill(labels.windowBounded, { from, until: formatDateTime(window.endsAt, timezone) });
}

/** عروض الواجهة (Table v2): العنوان، والزر، والنافذة بتوقيت النادي، والترتيب، والحالة الآن. */
export function ShowcaseTable({
  rows,
  labels,
  timezone,
}: {
  readonly rows: readonly ShowcaseAdminRow[];
  readonly labels: Labels;
  readonly timezone: string;
}) {
  const { columns } = labels;
  return (
    <DataTable
      caption={labels.title}
      columns={[
        columns.title,
        columns.action,
        columns.window,
        { label: columns.order, align: "numeric" },
        columns.state,
      ]}
      testId="showcase-table"
      compact
    >
      {rows.map((row) => {
        const title = row.record.content.title.ar;
        return (
          <tr key={row.record.id}>
            <Cell label={columns.title} slot="title">
              <RowLink
                href={showcaseOfferPath(row.record.id)}
                label={fill(labels.open, { name: title })}
              >
                {title}
              </RowLink>
            </Cell>
            <Cell label={columns.action} slot="meta" muted>
              {labels.ctaKinds[row.record.content.cta]}
            </Cell>
            <Cell label={columns.window} slot="value" muted>
              {windowText(row, labels, timezone)}
            </Cell>
            <Cell label={columns.order} align="numeric" muted>
              {formatNumber(row.record.content.sortOrder)}
            </Cell>
            <Cell label={columns.state} slot="badge">
              <ShowcaseStateBadge state={row.state} labels={labels} />
            </Cell>
          </tr>
        );
      })}
    </DataTable>
  );
}
