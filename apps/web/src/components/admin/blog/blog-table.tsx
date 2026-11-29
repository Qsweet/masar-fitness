import type { AdminArticleRow } from "@masar/db";
import type { BlogStatus } from "@masar/domain";
import { blogArticlePath } from "@/config/admin-blog";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { Cell, DataTable, RowLink } from "../ui/data-table";
import { Badge, type Tone } from "../ui/kit";
import styles from "./blog.module.css";

type Labels = AdminDictionary["blog"];

const TONES: Readonly<Record<BlogStatus, Tone>> = {
  draft: "neutral",
  in_review: "info",
  approved: "accent",
  published: "success",
  archived: "neutral",
};

export function BlogStatusBadge({ status, labels }: { status: BlogStatus; labels: Labels }) {
  return <Badge tone={TONES[status]}>{labels.statuses[status]}</Badge>;
}

/** مقال منشور تُعدَّل نسخته: النسخة المنشورة ظاهرة حتى يُنشر التعديل. */
export function LiveBadge({
  row,
  labels,
}: {
  row: { live: boolean; status: BlogStatus };
  labels: Labels;
}) {
  return row.live && row.status !== "published" ? (
    <span className={styles.inlineBadge}>
      <Badge tone="success">{labels.liveBadge}</Badge>
    </span>
  ) : null;
}

/** المقالات (Table v2): العنوان رابط المحرر، والموضوع، والمصدر، وآخر تعديل بتوقيت النادي، والحالة. */
export function BlogTable({
  rows,
  labels,
  timezone,
}: {
  readonly rows: readonly (AdminArticleRow & { readonly title: string })[];
  readonly labels: Labels;
  readonly timezone: string;
}) {
  const { columns } = labels;
  return (
    <DataTable
      caption={labels.title}
      columns={[columns.title, columns.topic, columns.origin, columns.updated, columns.status]}
      testId="blog-table"
      compact
    >
      {rows.map((row) => {
        const title = row.title === "" ? labels.untitled : row.title;
        return (
          <tr key={row.id}>
            <Cell label={columns.title} slot="title">
              <RowLink href={blogArticlePath(row.id)} label={fill(labels.open, { name: title })}>
                {title}
              </RowLink>
              <LiveBadge row={row} labels={labels} />
            </Cell>
            <Cell label={columns.topic} slot="aside" muted>
              {labels.topics[row.topic]}
            </Cell>
            <Cell label={columns.origin} muted>
              {
                labels.origins[
                  row.origin === "import" || row.origin === "pipeline" ? row.origin : "manual"
                ]
              }
            </Cell>
            {/* على الهاتف: التاريخ سطر ثانٍ خافت، فالعنوان أثقل ما في الصف */}
            <Cell label={columns.updated} slot="meta" muted nowrap>
              {formatDateTime(row.updatedAt, timezone)}
            </Cell>
            <Cell label={columns.status} slot="badge">
              <BlogStatusBadge status={row.status} labels={labels} />
            </Cell>
          </tr>
        );
      })}
    </DataTable>
  );
}
