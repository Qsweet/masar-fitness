"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { lookup } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
import {
  initialFieldForm,
  type FieldFormState,
  type FormIntent,
  type FormValues,
} from "@/server/admin/field-form";
import { buttonClass, Facts, type ButtonVariant } from "./kit";
import { SaveBar } from "./save-bar";
import { uiStyles as styles } from "./ui-styles";

export type FieldFormAction = (
  previous: FieldFormState,
  formData: FormData,
) => Promise<FieldFormState>;

export interface FieldForm {
  readonly state: FieldFormState;
  readonly formAction: (formData: FormData) => void;
  readonly pending: boolean;
  /** ما كتبه الموظف في الحقل، كما أعاده الخادم. */
  readonly value: (name: string) => string;
  /** نص خطأ الحقل من القاموس، أو undefined. */
  readonly errorOf: (name: string) => string | undefined;
  /** نص خطأ النموذج كله، أو null. */
  readonly formError: string | null;
}

/**
 * حالة نموذج بحقول كثيرة: Server Action بنموذج HTML عادي يعمل بلا JavaScript، ومعه يعود ما كُتب عند
 * الرفض، ويظهر خطأ كل حقل بجانبه، وينتقل التركيز إلى أعلى النموذج بعد كل رد.
 */
export function useFieldForm(
  action: FieldFormAction,
  values: FormValues,
  errors: Readonly<Record<string, string>>,
): FieldForm {
  const [state, formAction, pending] = useActionState(action, initialFieldForm(values));
  const fallback = lookup(errors, "fallback", "");
  const text = (reason: string, detail?: string): string =>
    fill(lookup(errors, reason, fallback), { name: detail ?? state.detail ?? "" });
  const hasFieldErrors = Object.keys(state.fields).length > 0;
  return {
    state,
    formAction,
    pending,
    value: (name) => state.values[name] ?? "",
    errorOf: (name) => {
      const reason = Object.hasOwn(state.fields, name) ? state.fields[name] : undefined;
      const detail = state.fieldDetails?.[name];
      return reason === undefined ? undefined : text(reason, detail);
    },
    formError:
      state.error === null ? (hasFieldErrors ? text("form.fix_fields") : null) : text(state.error),
  };
}

/**
 * أعلى النموذج: رسالة الخطأ إن وُجدت. ينتقل إليه التركيز بعد كل رد من الخادم (خطأ أو خطوة مراجعة)،
 * لا عند أول رسم.
 */
export function FormTop({ form }: { readonly form: FieldForm }) {
  const top = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const { state } = form;
  useEffect(() => {
    if (mounted.current) {
      top.current?.focus();
    }
    mounted.current = true;
  }, [state]);
  return (
    <div ref={top} tabIndex={-1} className={cx(styles.form, styles.formTop)}>
      {form.formError === null ? null : (
        <p role="alert" className={cx(styles.alert, styles.alertDanger)}>
          {form.formError}
        </p>
      )}
      {state.links === undefined ? null : (
        <ul className={styles.consequences} data-testid="form-links">
          {state.links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} prefetch={false}>
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface FormButtonProps {
  readonly form: FieldForm;
  readonly intent: FormIntent;
  readonly variant?: ButtonVariant;
  /** زر «عدّل» يعود إلى الحقول بلا فحص المتصفح للحقول الإلزامية. */
  readonly skipValidation?: boolean;
  readonly children: ReactNode;
}

export function FormButton({ form, intent, variant, skipValidation, children }: FormButtonProps) {
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      formNoValidate={skipValidation}
      disabled={form.pending}
      data-pending={form.pending}
      className={buttonClass({ variant: variant ?? "primary" })}
    >
      {children}
    </button>
  );
}

/** ما أُرسل ولم يُحفظ: خطوة «راجع»، أو رفض الخادم للنموذج أو لحقل منه. */
export function hasUnsaved(state: FieldFormState): boolean {
  return state.step === "confirm" || state.error !== null || Object.keys(state.fields).length > 0;
}

/** تذييل النموذج: شريط الحفظ v2 (يلتصق حين يتغير حقل أو لم يُحفظ المرسَل، ويحرس المغادرة). */
export function FormFooter({
  form,
  children,
}: {
  readonly form: FieldForm;
  readonly children: ReactNode;
}) {
  return <SaveBar unsaved={hasUnsaved(form.state)}>{children}</SaveBar>;
}

export interface ReviewLabels {
  readonly title: string;
  readonly confirm: string;
  readonly edit: string;
  readonly consequences: readonly string[];
}

interface ReviewStepProps {
  readonly form: FieldForm;
  readonly labels: ReviewLabels;
  readonly variant?: ButtonVariant;
}

/**
 * خطوة المراجعة: الخادم يعيد عرض ما سيُنفَّذ وعواقبه، والقيم تعود حقولًا مخفية فيُفحص كل شيء من جديد
 * عند التأكيد (ومعه رمز القفل المتفائل)، ولا يُنفَّذ إلا ما رُوجع.
 */
export function ReviewStep({ form, labels, variant }: ReviewStepProps) {
  const { state } = form;
  return (
    <>
      <p className={styles.stepTitle}>{labels.title}</p>
      <div data-testid="form-review">
        <Facts items={state.review} />
      </div>
      <ul className={styles.consequences}>
        {labels.consequences.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {Object.entries(state.values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <FormFooter form={form}>
        <FormButton form={form} intent="confirm" variant={variant ?? "primary"}>
          {labels.confirm}
        </FormButton>
        <FormButton form={form} intent="edit" variant="ghost" skipValidation>
          {labels.edit}
        </FormButton>
      </FormFooter>
    </>
  );
}

export { styles as formStyles };
