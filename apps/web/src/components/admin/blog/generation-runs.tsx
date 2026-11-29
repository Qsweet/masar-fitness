import type { GenerationRunRow } from "@masar/db";
import { formatUsdCents } from "@masar/domain";
import { blogArticlePath } from "@/config/admin-blog";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { formatNumber } from "@/i18n/format";
import { Cell, DataTable, RowLink } from "../ui/data-table";
import { Badge, EmptyState } from "../ui/kit";

/** سجل دورات التوليد (القرار 125): البداية والحالة والتكلفة والرموز والمقال الناتج. بلا نصوص ولا مطالبات. */
export function GenerationRuns({
  runs,
  timezone,
  dictionary,
}: {
  readonly runs: readonly GenerationRunRow[];
  readonly timezone: string;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog.generation;
  if (runs.length === 0) {
    return <EmptyState icon="clock" title={text.runsEmpty} />;
  }
  const { columns } = text;
  return (
    <DataTable
      caption={text.runsTitle}
      columns={[
        columns.started,
        columns.status,
        { label: columns.cost, align: "numeric" },
        columns.tokens,
        columns.article,
      ]}
      testId="generation-runs"
      compact
    >
      {runs.map((run) => (
        <tr key={run.id}>
          <Cell label={columns.started} slot="title" nowrap>
            {formatDateTime(run.startedAt, timezone)}
          </Cell>
          <Cell label={columns.status} slot="badge">
            <Badge tone={run.status === "failed" ? "danger" : "neutral"}>
              {text.runStatuses[run.status]}
            </Badge>
          </Cell>
          <Cell label={columns.cost} align="numeric" slot="value">
            {formatUsdCents(run.costCents)}
          </Cell>
          <Cell label={columns.tokens} muted>
            {`${formatNumber(run.inputTokens)} / ${formatNumber(run.outputTokens)}`}
          </Cell>
          <Cell label={columns.article} muted>
            {run.articleId === null ? (
              ""
            ) : (
              <RowLink href={blogArticlePath(run.articleId)} label={dictionary.blog.nav.editor}>
                {dictionary.blog.nav.editor}
              </RowLink>
            )}
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}
