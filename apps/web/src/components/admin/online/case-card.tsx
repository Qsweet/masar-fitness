import type { AdminDictionary } from "@/i18n/admin";
import { formatDay } from "@/i18n/admin/format";
import { replySupportCaseAction } from "@/server/admin/actions/online-support";
import type { AdminSupportCaseRow } from "@/server/admin/online/queries";
import { AdminForm } from "../admin-form";
import { SelectField, TextAreaField } from "../ui/fields";
import { Badge, Card, Ltr, type Tone } from "../ui/kit";
import styles from "./online.module.css";

type Text = AdminDictionary["online"]["cases"];

const REPLY_MAX_LENGTH = 1500;
const REPLY_ROWS = 4;
const STATUS_TONES: Readonly<Record<string, Tone>> = { open: "warning", answered: "success" };

function statusLabel(status: string, text: Text): string {
  return status === "open" || status === "answered" || status === "closed"
    ? text.statuses[status]
    : status;
}

interface ReplyFormProps {
  readonly item: AdminSupportCaseRow;
  readonly text: Text;
  readonly errors: AdminDictionary["errors"];
}

function ReplyForm({ item, text, errors }: ReplyFormProps) {
  return (
    <AdminForm
      action={replySupportCaseAction}
      labels={{ submit: text.submit, errors }}
      variant="secondary"
      block
    >
      <input type="hidden" name="caseId" value={item.id} />
      <TextAreaField
        id={`case-answer-${item.id}`}
        name="answer"
        label={text.answer}
        hint={text.answerHint}
        rows={REPLY_ROWS}
        maxLength={REPLY_MAX_LENGTH}
        defaultValue={item.answer ?? ""}
        required
      />
      <SelectField
        id={`case-status-${item.id}`}
        name="status"
        label={text.status}
        defaultValue={item.status === "closed" ? "closed" : "answered"}
        options={[
          { value: "answered", label: text.statusOptions.answered },
          { value: "closed", label: text.statusOptions.closed },
        ]}
      />
    </AdminForm>
  );
}

interface CaseCardProps extends ReplyFormProps {
  readonly timezone: string;
  /** الرد يحتاج `catalog.write`؛ القارئ يرى السؤال والرد المحفوظ وحدهما. */
  readonly canReply: boolean;
}

/** استفسار مشترك: البرنامج وحاله في الرأس، ثم السؤال، ثم نموذج الرد أو الرد المحفوظ للقارئ. */
export function CaseCard({ item, text, errors, timezone, canReply }: CaseCardProps) {
  const badge = (
    <Badge tone={STATUS_TONES[item.status] ?? "neutral"}>{statusLabel(item.status, text)}</Badge>
  );
  return (
    <Card title={item.programNameAr} badge={badge} action={<Ltr>{item.subscriberEmail}</Ltr>}>
      <div className={styles.body}>
        <p className={styles.note}>{formatDay(item.createdAt, timezone)}</p>
        <blockquote className={styles.quote}>
          <span className={styles.quoteLabel}>{text.question}</span>
          {item.question}
        </blockquote>
        {canReply ? (
          <div className={styles.form}>
            <ReplyForm item={item} text={text} errors={errors} />
          </div>
        ) : (
          <>
            <blockquote className={styles.quote}>
              <span className={styles.quoteLabel}>{text.answer}</span>
              {item.answer ?? text.noAnswer}
            </blockquote>
            <p className={styles.note}>{text.readOnly}</p>
          </>
        )}
      </div>
    </Card>
  );
}
