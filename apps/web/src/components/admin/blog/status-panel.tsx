import type { AdminArticleRecord } from "@masar/db";
import { hasPermission, isValidReviewer, nextBlogStatus, type StaffRole } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import {
  archiveBlogAction,
  publishBlogAction,
  rereviewBlogAction,
  restoreBlogAction,
  submitBlogAction,
} from "@/server/admin/actions/blog-status";
import type { PublishCheck } from "@/server/admin/blog/publish-check";
import { AdminForm, type AdminAction } from "../admin-form";
import { Alert } from "../ui/kit";
import { ActionRow, SettingsSection } from "../ui/section";
import styles from "./blog.module.css";

interface PanelProps {
  readonly record: AdminArticleRecord;
  readonly check: PublishCheck;
  readonly role: StaffRole;
  readonly dictionary: AdminDictionary;
}

/** ما يمنع النشر: بوابة المراجعة، ثم فحص المحتوى بمواضعه. */
export function PublishBlockers({ check, dictionary }: Omit<PanelProps, "record" | "role">) {
  const text = dictionary.blog.status;
  return (
    <SettingsSection
      title={text.blockersTitle}
      description={text.blockersLead}
      testId="blog-blockers"
    >
      {check.blockers.length === 0 ? (
        <Alert tone="success">{text.ready}</Alert>
      ) : (
        <ul className={styles.problems}>
          {check.blockers.map((blocker) => (
            <li key={blocker}>{text.blockers[blocker]}</li>
          ))}
        </ul>
      )}
      <h3 className={styles.blockKind}>{text.contentTitle}</h3>
      {check.content.length === 0 ? (
        <p className={styles.note}>{text.contentOk}</p>
      ) : (
        <ul className={styles.problems} dir="ltr">
          {check.content.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}

interface Move {
  readonly key: string;
  readonly title: string;
  readonly hint: string;
  readonly action: AdminAction;
  readonly variant: "primary" | "secondary" | "danger";
}

/** منشور بلا مراجعة (القرار 153)، أو مراجعه لم يعد صالحًا فاختفى (القرار 129): يعود إلى المراجعة. */
function needsRereview(record: AdminArticleRecord): boolean {
  const review = record.latestReview;
  return review === null || !isValidReviewer(review.reviewer);
}

interface MoveSpec {
  readonly key: "submit" | "publish" | "rereview" | "restore" | "archive";
  readonly permission: "blog.write" | "blog.publish";
  readonly action: AdminAction;
  readonly variant: Move["variant"];
}

/** الأفعال بترتيب عرضها، وصلاحية كلٍّ؛ الانتقال نفسه يقرر هل يجوز من الحالة. */
const MOVES: readonly MoveSpec[] = [
  { key: "submit", permission: "blog.write", action: submitBlogAction, variant: "primary" },
  { key: "publish", permission: "blog.publish", action: publishBlogAction, variant: "primary" },
  { key: "rereview", permission: "blog.publish", action: rereviewBlogAction, variant: "secondary" },
  { key: "restore", permission: "blog.publish", action: restoreBlogAction, variant: "secondary" },
  { key: "archive", permission: "blog.publish", action: archiveBlogAction, variant: "danger" },
];

function moves({ record, role, dictionary }: Omit<PanelProps, "check">): Move[] {
  const text = dictionary.blog.status;
  return MOVES.filter(
    (spec) =>
      hasPermission(role, spec.permission) &&
      nextBlogStatus(record.status, spec.key) !== null &&
      (spec.key !== "rereview" || needsRereview(record)),
  ).map((spec) => ({
    key: spec.key,
    title: text[spec.key],
    hint: text[`${spec.key}Hint`],
    action: spec.action,
    variant: spec.variant,
  }));
}

/** الأفعال المتاحة في حالة المقال لمن يملكها: كل فعل نموذج صغير يعمل بلا JavaScript. */
export function StatusActions(props: Omit<PanelProps, "check">) {
  const { record, dictionary } = props;
  return (
    <SettingsSection
      title={dictionary.blog.status.actionsTitle}
      description={dictionary.blog.status.actionsLead}
    >
      <div className={styles.actions}>
        {moves(props).map((move) => (
          <ActionRow key={move.key} title={move.title} lead={move.hint}>
            <AdminForm
              action={move.action}
              labels={{ submit: move.title, errors: dictionary.errors }}
              variant={move.variant}
              inline
            >
              <input type="hidden" name="id" value={record.id} />
              <input type="hidden" name="lockToken" value={record.lockToken} />
              <input type="hidden" name="versionId" value={record.current.id} />
            </AdminForm>
          </ActionRow>
        ))}
      </div>
    </SettingsSection>
  );
}
