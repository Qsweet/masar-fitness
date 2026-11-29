import type { AdminArticleRecord } from "@masar/db";
import { hasPermission, nextBlogStatus, type StaffRole } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import {
  archiveBlogAction,
  publishBlogAction,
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
    <SettingsSection title={text.blockersTitle} description={text.lead} testId="blog-blockers">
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

function moves({ record, role, dictionary }: Omit<PanelProps, "check">): Move[] {
  const text = dictionary.blog.status;
  const can = (transition: Parameters<typeof nextBlogStatus>[1]) =>
    nextBlogStatus(record.status, transition) !== null;
  const write = hasPermission(role, "blog.write");
  const publish = hasPermission(role, "blog.publish");
  return [
    ...(write && can("submit")
      ? [
          {
            key: "submit",
            title: text.submit,
            hint: text.submitHint,
            action: submitBlogAction,
            variant: "primary" as const,
          },
        ]
      : []),
    ...(publish && can("publish")
      ? [
          {
            key: "publish",
            title: text.publish,
            hint: text.publishHint,
            action: publishBlogAction,
            variant: "primary" as const,
          },
        ]
      : []),
    ...(publish && can("restore")
      ? [
          {
            key: "restore",
            title: text.restore,
            hint: text.restoreHint,
            action: restoreBlogAction,
            variant: "secondary" as const,
          },
        ]
      : []),
    ...(publish && can("archive")
      ? [
          {
            key: "archive",
            title: text.archive,
            hint: text.archiveHint,
            action: archiveBlogAction,
            variant: "danger" as const,
          },
        ]
      : []),
  ];
}

/** الأفعال المتاحة في حالة المقال لمن يملكها: كل فعل نموذج صغير يعمل بلا JavaScript. */
export function StatusActions(props: Omit<PanelProps, "check">) {
  const { record, dictionary } = props;
  return (
    <SettingsSection title={dictionary.blog.status.title} description={dictionary.blog.status.lead}>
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
            </AdminForm>
          </ActionRow>
        ))}
      </div>
    </SettingsSection>
  );
}
