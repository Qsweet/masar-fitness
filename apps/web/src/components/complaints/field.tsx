import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import styles from "../checkout/fields.module.css";

/** حقول صفحتي الشكاوى (القرار 185) بأنماط نموذج الشراء: تسمية وتلميح وخطأ مربوطة بالحقل. */
export const complaintFieldId = (field: string): string => `complaint-${field}`;
const hintId = (field: string) => `${complaintFieldId(field)}-hint`;
const errorId = (field: string) => `${complaintFieldId(field)}-error`;

interface FieldText {
  readonly field: string;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
}

/** خصائص الحقل نفسه: المعرّف والاسم والربط بالتلميح والخطأ. */
export function fieldProps({ field, hint, error }: FieldText) {
  return {
    id: complaintFieldId(field),
    name: field,
    className: styles.input,
    "aria-describedby":
      cx(hint !== undefined && hintId(field), error !== undefined && errorId(field)) || undefined,
    "aria-invalid": error === undefined ? undefined : true,
  };
}

interface FieldProps extends FieldText {
  readonly label: string;
  readonly children: ReactNode;
}

export function ComplaintFieldBox({ field, label, hint, error, children }: FieldProps) {
  return (
    <div className={styles.field}>
      <label htmlFor={complaintFieldId(field)} className={styles.label}>
        {label}
      </label>
      {children}
      {hint === undefined ? null : (
        <p id={hintId(field)} className={styles.hint}>
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={errorId(field)} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
