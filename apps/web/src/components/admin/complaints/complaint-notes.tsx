import { COMPLAINT_NOTE_MAX } from "@/config/admin-complaints";
import { addComplaintNoteAction } from "@/server/admin/actions/complaints";
import { formatDateTime } from "@/i18n/admin/format";
import { AdminForm } from "../admin-form";
import { TextAreaField } from "../ui/fields";
import { Card } from "../ui/kit";
import type { ComplaintFormProps } from "./complaint-forms";
import styles from "./complaints.module.css";

const NOTE_ROWS = 3;

/** الملاحظات الداخلية (القرار 185): للموظفين وحدهم، تُضاف ولا تُعدَّل. */
export function ComplaintNotes({
  complaint,
  dictionary,
  timeZone,
}: ComplaintFormProps & { readonly timeZone: string }) {
  const text = dictionary.complaints.notes;
  return (
    <Card title={text.title} description={text.lead}>
      {complaint.notes.length === 0 ? (
        <p className={styles.meta}>{text.empty}</p>
      ) : (
        <ul className={styles.notes} data-testid="complaint-notes">
          {complaint.notes.map((note) => (
            <li key={note.id} className={styles.note}>
              <p className={styles.meta}>
                <bdi>{note.authorName}</bdi> · {formatDateTime(note.createdAt, timeZone)}
              </p>
              <p className={styles.text} dir="auto">
                {note.body}
              </p>
            </li>
          ))}
        </ul>
      )}
      <AdminForm
        action={addComplaintNoteAction}
        labels={{ submit: text.submit, errors: dictionary.errors }}
        variant="secondary"
      >
        <input type="hidden" name="complaintId" value={complaint.id} />
        <TextAreaField
          id="complaint-note"
          name="note"
          label={text.field}
          rows={NOTE_ROWS}
          maxLength={COMPLAINT_NOTE_MAX}
          required
        />
      </AdminForm>
    </Card>
  );
}
