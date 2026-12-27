import type { ComplaintAssignee, ComplaintDetail } from "@masar/db";
import { COMPLAINT_PRIORITIES, nextComplaintStatuses } from "@masar/domain";
import type { ReactNode } from "react";
import { COMPLAINT_NOTE_MAX } from "@/config/admin-complaints";
import type { AdminDictionary } from "@/i18n/admin";
import {
  assignComplaintAction,
  moveComplaintAction,
  prioritizeComplaintAction,
  respondComplaintAction,
} from "@/server/admin/actions/complaints";
import { AdminForm, type AdminAction } from "../admin-form";
import { SelectField, TextAreaField } from "../ui/fields";
import { Card } from "../ui/kit";
import styles from "./complaints.module.css";

const REASON_ROWS = 2;

export interface ComplaintFormProps {
  readonly complaint: ComplaintDetail;
  readonly dictionary: AdminDictionary;
}

interface ShellProps extends ComplaintFormProps {
  readonly action: AdminAction;
  readonly submit: string;
  readonly primary?: boolean;
  readonly children?: ReactNode;
}

/** نموذج فعل واحد على الشكوى، ومعه النسخة التي رآها الموظف. */
function ComplaintForm({ complaint, dictionary, action, submit, primary, children }: ShellProps) {
  return (
    <AdminForm
      action={action}
      labels={{ submit, errors: dictionary.errors }}
      variant={primary === true ? "primary" : "secondary"}
      inline
    >
      <input type="hidden" name="complaintId" value={complaint.id} />
      <input type="hidden" name="revision" value={complaint.revision} />
      {children}
    </AdminForm>
  );
}

function RespondCard(props: ComplaintFormProps) {
  const { forms } = props.dictionary.complaints;
  return props.complaint.firstRespondedAt !== null ? null : (
    <Card title={forms.respondTitle} description={forms.respondLead}>
      <ComplaintForm
        {...props}
        action={respondComplaintAction}
        submit={forms.respondSubmit}
        primary
      />
    </Card>
  );
}

function MoveCard(props: ComplaintFormProps) {
  const { forms, statuses } = props.dictionary.complaints;
  const next = nextComplaintStatuses(props.complaint.status);
  const unanswered = props.complaint.firstRespondedAt === null;
  return (
    <Card title={forms.moveTitle} description={next.length === 0 ? undefined : forms.moveLead}>
      {next.length === 0 ? (
        <p className={styles.text}>{forms.closed}</p>
      ) : (
        <ComplaintForm {...props} action={moveComplaintAction} submit={forms.moveSubmit}>
          <SelectField
            id="complaint-status"
            name="status"
            label={forms.moveField}
            options={next.map((status) => ({ value: status, label: statuses[status] }))}
          />
          {unanswered ? (
            <TextAreaField
              id="complaint-reason"
              name="reason"
              label={forms.reasonField}
              hint={forms.reasonHint}
              rows={REASON_ROWS}
              maxLength={COMPLAINT_NOTE_MAX}
            />
          ) : null}
        </ComplaintForm>
      )}
    </Card>
  );
}

function PriorityCard(props: ComplaintFormProps) {
  const { forms, priorities, detail } = props.dictionary.complaints;
  return (
    <Card title={forms.priorityTitle}>
      <ComplaintForm {...props} action={prioritizeComplaintAction} submit={forms.prioritySubmit}>
        <SelectField
          id="complaint-priority"
          name="priority"
          label={detail.priority}
          defaultValue={props.complaint.priority}
          options={COMPLAINT_PRIORITIES.map((value) => ({ value, label: priorities[value] }))}
        />
      </ComplaintForm>
    </Card>
  );
}

function AssignCard({
  assignees,
  ...props
}: ComplaintFormProps & { readonly assignees: readonly ComplaintAssignee[] }) {
  const { forms, unassigned, detail } = props.dictionary.complaints;
  return (
    <Card title={forms.assignTitle} description={forms.assignLead}>
      <ComplaintForm {...props} action={assignComplaintAction} submit={forms.assignSubmit}>
        <SelectField
          id="complaint-assignee"
          name="assigneeId"
          label={detail.assignee}
          defaultValue={props.complaint.assigneeId ?? ""}
          options={[
            { value: "", label: unassigned },
            ...assignees.map(({ id, displayName }) => ({ value: id, label: displayName })),
          ]}
        />
      </ComplaintForm>
    </Card>
  );
}

/** أفعال الشكوى: الرد أولًا لأنه ما تُحسب عليه المدة، ثم الحالة والأولوية والمسؤول. */
export function ComplaintForms(
  props: ComplaintFormProps & { readonly assignees: readonly ComplaintAssignee[] },
) {
  const { complaint, dictionary } = props;
  return (
    <>
      <RespondCard complaint={complaint} dictionary={dictionary} />
      <MoveCard complaint={complaint} dictionary={dictionary} />
      <PriorityCard complaint={complaint} dictionary={dictionary} />
      <AssignCard {...props} />
    </>
  );
}
