import type { ReferenceRecord, ReviewRecord } from "@masar/db";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { verifyReferenceAction } from "@/server/admin/actions/blog-review";
import { AdminForm } from "../admin-form";
import { Badge } from "../ui/kit";
import styles from "./blog.module.css";

interface ReferencesProps {
  readonly articleId: string;
  readonly references: readonly ReferenceRecord[];
  /** المراجع المسمّى يسجّل التحقق؛ غيره يرى فقط */
  readonly canVerify: boolean;
  readonly timezone: string;
  readonly dictionary: AdminDictionary;
}

/**
 * مراجع النسخة للمراجع (القرار 122): العنوان والناشر والرابط يُفتح في نافذة جديدة، والمقطع المقتبس ليقارنه
 * بالمصدر، ثم «فتحتُ الرابط وتحققت» مرة لكل مرجع (يُسجَّل بالاسم والوقت).
 */
export function ReviewReferences(props: ReferencesProps) {
  const { dictionary, timezone } = props;
  const text = dictionary.blog.review;
  return (
    <ol className={styles.references} data-testid="review-references">
      {props.references.map((reference) => (
        <li key={reference.id} className={styles.reference}>
          <strong>
            [{reference.position}] <bdi lang={reference.lang ?? undefined}>{reference.title}</bdi>
          </strong>
          <span className={styles.note}>
            {reference.publisher.ar} · {reference.year}
          </span>
          <a
            href={reference.url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.referenceUrl}
          >
            {text.openLink}: {reference.url}
          </a>
          {reference.excerpt === "" ? (
            <p className={styles.note}>{text.noExcerpt}</p>
          ) : (
            <blockquote className={styles.excerpt} dir="auto" lang={reference.lang ?? undefined}>
              {reference.excerpt}
            </blockquote>
          )}
          {reference.verifiedAt === null ? (
            props.canVerify ? (
              <AdminForm
                action={verifyReferenceAction}
                labels={{ submit: text.verify, errors: dictionary.errors }}
                variant="secondary"
                inline
              >
                <input type="hidden" name="id" value={props.articleId} />
                <input type="hidden" name="referenceId" value={reference.id} />
              </AdminForm>
            ) : (
              <Badge tone="warning">{dictionary.blog.references.unverified}</Badge>
            )
          ) : (
            <Badge tone="success">
              {fill(text.verifiedAt, { date: formatDateTime(reference.verifiedAt, timezone) })}
            </Badge>
          )}
        </li>
      ))}
    </ol>
  );
}

/** المراجعات السابقة الأحدث أولًا: من، وماذا قرر، ومتى، وملاحظته. */
export function ReviewHistory({
  reviews,
  timezone,
  dictionary,
}: {
  readonly reviews: readonly ReviewRecord[];
  readonly timezone: string;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog.review;
  if (reviews.length === 0) {
    return <p className={styles.note}>{text.historyEmpty}</p>;
  }
  return (
    <ul className={styles.references}>
      {reviews.map((review) => (
        <li key={review.id} className={styles.reference}>
          <span>
            {fill(text.historyLine, {
              name: review.reviewer.name.ar,
              decision: text.decisions[review.decision],
              date: formatDateTime(review.createdAt, timezone),
            })}
          </span>
          {review.notes === "" ? null : <p className={styles.excerpt}>{review.notes}</p>}
        </li>
      ))}
    </ul>
  );
}
