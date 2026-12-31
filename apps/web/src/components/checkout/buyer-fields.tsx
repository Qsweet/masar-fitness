import type { ReactNode } from "react";
import {
  MAX_EMAIL_INPUT_LENGTH,
  MAX_MOBILE_INPUT_LENGTH,
  MAX_NAME_INPUT_LENGTH,
} from "@/config/checkout";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import type { CheckoutFormState } from "@/server/checkout/form-state";
import { errorText } from "./error-text";
import { errorId, FIELD_IDS } from "./field-ids";
import styles from "./fields.module.css";

const MOBILE_HINT_ID = "buyer-mobile-hint";
const EMAIL_HINT_ID = "buyer-email-hint";

type BuyerField = "name" | "mobile" | "email";
type Labels = Pick<Dictionary, "checkout">;

/** خصائص الوصول للحقل: التلميح ورسالة الخطأ بجانبه مربوطان بـaria-describedby. */
function fieldAria(field: BuyerField, state: CheckoutFormState, hintId?: string) {
  const invalid = state.errors[field] !== undefined;
  return {
    "aria-describedby": cx(hintId, invalid && errorId(field)) || undefined,
    "aria-invalid": invalid || undefined,
  };
}

interface FieldProps {
  readonly field: BuyerField;
  readonly label: string;
  readonly hint?: { readonly id: string; readonly text: string };
  readonly state: CheckoutFormState;
  readonly dictionary: Labels;
  readonly children: ReactNode;
}

/** تسمية وتلميح وحقل ورسالة خطئه بجانبه. */
function Field({ field, label, hint, state, dictionary, children }: FieldProps) {
  const reason = state.errors[field];
  return (
    <div className={styles.field}>
      <label htmlFor={FIELD_IDS[field]} className={styles.label}>
        {label}
      </label>
      {children}
      {hint === undefined ? null : (
        <p id={hint.id} className={styles.hint}>
          {hint.text}
        </p>
      )}
      {reason === undefined ? null : (
        <p id={errorId(field)} className={styles.error}>
          {errorText(reason, dictionary)}
        </p>
      )}
    </div>
  );
}

function EmailField({ state, dictionary }: { state: CheckoutFormState; dictionary: Labels }) {
  const { form } = dictionary.checkout;
  return (
    <Field
      field="email"
      label={form.email}
      hint={{ id: EMAIL_HINT_ID, text: form.emailHint }}
      state={state}
      dictionary={dictionary}
    >
      <input
        id={FIELD_IDS.email}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        dir="ltr"
        defaultValue={state.values.email}
        maxLength={MAX_EMAIL_INPUT_LENGTH}
        required
        className={styles.input}
        {...fieldAria("email", state, EMAIL_HINT_ID)}
      />
    </Field>
  );
}

/** الحقول الثلاثة: الاسم والجوال والبريد. */
export function BuyerFields({
  state,
  dictionary,
  account,
}: {
  state: CheckoutFormState;
  dictionary: Labels;
  /** التقسيط: جوال الحساب نفسه لا يُغيَّر هنا، فروابط الدفعات تصله (القرار 220). */
  account: { readonly mobile: string; readonly mobileHint: string } | null;
}) {
  const { form } = dictionary.checkout;
  const shared = { state, dictionary };
  return (
    <div className={styles.twoCol}>
      <Field field="name" label={form.name} {...shared}>
        <input
          id={FIELD_IDS.name}
          name="name"
          defaultValue={state.values.name}
          autoComplete="name"
          maxLength={MAX_NAME_INPUT_LENGTH}
          required
          className={styles.input}
          {...fieldAria("name", state)}
        />
      </Field>
      <Field
        field="mobile"
        label={form.mobile}
        hint={{ id: MOBILE_HINT_ID, text: account?.mobileHint ?? form.mobileHint }}
        {...shared}
      >
        <input
          id={FIELD_IDS.mobile}
          name="mobile"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          defaultValue={account?.mobile ?? state.values.mobile}
          readOnly={account !== null}
          maxLength={MAX_MOBILE_INPUT_LENGTH}
          required
          className={styles.input}
          {...fieldAria("mobile", state, MOBILE_HINT_ID)}
        />
      </Field>
      <EmailField {...shared} />
    </div>
  );
}
