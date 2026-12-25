"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { lookup } from "@/i18n/admin";
import { cx } from "@/lib/cx";
import { EMPTY_FORM_STATE, type AdminFormState } from "@/server/admin/form";
import { buttonClass, type ButtonVariant } from "./ui/kit";
import { SaveBar } from "./ui/save-bar";
import { uiStyles as styles } from "./ui/ui-styles";

export type AdminAction = (previous: AdminFormState, formData: FormData) => Promise<AdminFormState>;

export interface AdminFormLabels {
  readonly submit: string;
  /** نصوص الأسباب من قاموس اللوحة (`errors`)، ومنها `fallback`. */
  readonly errors: Readonly<Record<string, string>>;
}

interface AdminFormProps {
  readonly action: AdminAction;
  readonly labels: AdminFormLabels;
  readonly variant?: ButtonVariant;
  /** الحقول والزر في صف واحد (نماذج الإدارة القصيرة). */
  readonly inline?: boolean;
  /** زر بعرض النموذج (بطاقة صفحات البوابة)؛ وإلا تذييل بشريط الحفظ. */
  readonly block?: boolean;
  readonly children?: ReactNode;
}

interface SubmitActionProps {
  readonly pending: boolean;
  readonly variant: ButtonVariant;
  readonly block: boolean;
  readonly label: string;
}

function SubmitAction({ pending, variant, block, label }: SubmitActionProps) {
  return (
    <button
      type="submit"
      disabled={pending}
      data-pending={pending}
      className={buttonClass({ variant, block, size: block ? "large" : "medium" })}
    >
      {label}
    </button>
  );
}

/**
 * نموذج لوحة التحكم: Server Action بنموذج HTML عادي يعمل بلا JavaScript، ومعه يتعطل الزر أثناء
 * الانتظار بمؤشر دوّار (بلا تغيّر في عرضه) وينتقل التركيز إلى رسالة الخطأ. الحقول أبناء من الخادم.
 */
export function AdminForm({
  action,
  labels,
  variant = "primary",
  inline,
  block,
  children,
}: AdminFormProps) {
  const [state, formAction, pending] = useActionState(action, EMPTY_FORM_STATE);
  const alert = useRef<HTMLParagraphElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    alert.current?.focus();
    // نجاح بلا انتقال (نموذج قصير في الصفحة نفسها): يُفرَّغ كما كان. الرفض يُبقي ما كتبه الموظف.
    if (state !== EMPTY_FORM_STATE && state.error === null) {
      form.current?.reset();
    }
  }, [state]);
  // React يفرّغ النموذج بعد كل إجراء، فيضيع ما كُتب عند الرفض. الإرسال اليدوي داخل انتقال يتجاوز
  // التفريغ، و`action` يبقى ليعمل النموذج بلا JavaScript.
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => {
      formAction(data);
    });
  };
  const fallback = lookup(labels.errors, "fallback", "");
  return (
    <form ref={form} action={formAction} onSubmit={submit} className={styles.form}>
      {state.error === null ? null : (
        <p ref={alert} tabIndex={-1} role="alert" className={cx(styles.alert, styles.alertDanger)}>
          {lookup(labels.errors, state.error, fallback)}
        </p>
      )}
      <div className={inline === true ? styles.inlineForm : styles.form}>
        {children}
        {inline === true || block === true ? (
          <SubmitAction
            pending={pending}
            variant={variant}
            block={block === true}
            label={labels.submit}
          />
        ) : (
          <SaveBar unsaved={state.error !== null}>
            <SubmitAction pending={pending} variant={variant} block={false} label={labels.submit} />
          </SaveBar>
        )}
      </div>
    </form>
  );
}
