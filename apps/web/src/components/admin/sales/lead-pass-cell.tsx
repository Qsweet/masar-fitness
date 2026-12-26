import type { LeadRequestRow } from "@masar/db";
import { AdminForm } from "@/components/admin/admin-form";
import { CheckboxField } from "@/components/admin/ui/fields";
import { Badge } from "@/components/admin/ui/kit";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { resetTrialPassAction } from "@/server/admin/actions/sales-leads";
import styles from "./sales.module.css";

type LeadsText = AdminDictionary["sales"]["leads"];

interface LeadPassCellProps {
  readonly row: LeadRequestRow;
  readonly text: LeadsText;
  readonly timeZone: string;
  readonly now: Date;
  /** نصوص أخطاء اللوحة لمن يملك إلغاء التذكرة (المالك والمدير)، وإلا null: لا يظهر الإلغاء. */
  readonly resetErrors: Readonly<Record<string, string>> | null;
}

/**
 * «إلغاء التذكرة» بخطوتين: فتح التفاصيل، ثم خانة تأكيد مطلوبة يفحصها الخادم أيضًا. يعمل بلا JavaScript.
 * الاسم يدخل تسمية الخانة ليميّز قارئ الشاشة صف كل زائر.
 */
function ResetPass({
  row,
  text,
  errors,
}: {
  readonly row: LeadRequestRow;
  readonly text: LeadsText["reset"];
  readonly errors: Readonly<Record<string, string>>;
}) {
  return (
    <details className={styles.rowDetails} data-testid="lead-reset">
      <summary>{text.open}</summary>
      <p className={styles.note}>{text.warning}</p>
      <AdminForm
        action={resetTrialPassAction}
        labels={{ submit: text.submit, errors }}
        variant="danger"
        inline
      >
        <input type="hidden" name="leadId" value={row.id} />
        <CheckboxField
          id={`lead-reset-${row.id}`}
          name="confirm"
          value="yes"
          required
          label={fill(text.confirm, { name: row.name })}
        />
      </AdminForm>
    </details>
  );
}

/** حال التذكرة عند فتح الصفحة: صالحة حتى تاريخ، أو منتهية؛ ومعها إلغاؤها لمن يملكه. الاستفسار بلا تذكرة. */
export function LeadPassCell({ row, text, timeZone, now, resetErrors }: LeadPassCellProps) {
  if (row.trialExpiresAt === null) {
    return null;
  }
  const valid = row.trialExpiresAt.getTime() > now.getTime();
  const date = formatDay(row.trialExpiresAt, timeZone);
  return (
    <>
      <Badge tone={valid ? "success" : "neutral"}>
        {fill(valid ? text.pass.valid : text.pass.expired, { date })}
      </Badge>
      {resetErrors === null ? null : <ResetPass row={row} text={text.reset} errors={resetErrors} />}
    </>
  );
}
