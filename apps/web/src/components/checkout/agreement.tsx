import type { Dictionary } from "@/i18n/dictionaries";
import type { AgreementLinks } from "@/server/checkout/agreement";
import { errorText } from "./error-text";
import { errorId, FIELD_IDS } from "./field-ids";
import styles from "./fields.module.css";

const PLACEHOLDER = /\{(terms|returns|privacy)\}/;

interface AgreementProps {
  readonly links: AgreementLinks;
  readonly checked: boolean;
  readonly reason: string | undefined;
  readonly labels: Dictionary["checkout"];
}

/** موافقة صريحة لا محددة مسبقًا، وروابطها في تبويب جديد فلا تضيع البيانات المكتوبة. */
export function Agreement({ links, checked, reason, labels }: AgreementProps) {
  const { agreement } = labels.form;
  const invalid = reason !== undefined;
  return (
    <div className={styles.field}>
      <label className={styles.agreement}>
        <input
          id={FIELD_IDS.agreement}
          type="checkbox"
          name="agreement"
          value="yes"
          defaultChecked={checked}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId("agreement") : undefined}
        />
        <span>
          {agreement.text.split(PLACEHOLDER).map((part) =>
            part === "terms" || part === "returns" || part === "privacy" ? (
              <a key={part} href={links[part]} target="_blank" rel="noopener">
                {agreement[part]}
              </a>
            ) : (
              part
            ),
          )}
        </span>
      </label>
      {invalid ? (
        <p id={errorId("agreement")} className={styles.error}>
          {errorText(reason, { checkout: labels })}
        </p>
      ) : null}
    </div>
  );
}
