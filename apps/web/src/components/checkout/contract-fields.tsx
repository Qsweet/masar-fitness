import type { ReactNode } from "react";
import { MAX_NAME_INPUT_LENGTH } from "@/config/checkout";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import type { CheckoutFormState } from "@/server/checkout/form-state";
import { errorText } from "./error-text";
import { errorId, FIELD_IDS } from "./field-ids";
import contractStyles from "./contract-fields.module.css";
import styles from "./fields.module.css";

/** العقد كما رسمه الخادم: نصه ونسخته من القراءة نفسها، ولا يمر النص في حالة النموذج (القرار 183). */
export interface ContractView {
  readonly version: string;
  readonly title: string;
  readonly href: string;
  readonly body: ReactNode;
  readonly labels: Dictionary["contract"]["form"];
}

interface ContractFieldsProps {
  readonly contract: ContractView;
  readonly state: CheckoutFormState;
  readonly labels: Dictionary["checkout"];
}

const HINT_ID = "contract-signature-hint";

function FieldError({
  field,
  state,
  labels,
}: Pick<ContractFieldsProps, "state" | "labels"> & {
  readonly field: "signature" | "contract";
}) {
  const reason = state.errors[field];
  return reason === undefined ? null : (
    <p id={errorId(field)} className={styles.error}>
      {errorText(reason, { checkout: labels })}
    </p>
  );
}

function SignatureField({ contract, state, labels }: ContractFieldsProps) {
  const invalid = state.errors.signature !== undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={FIELD_IDS.signature} className={styles.label}>
        {contract.labels.signature}
      </label>
      <input
        id={FIELD_IDS.signature}
        name="signature"
        autoComplete="off"
        defaultValue={state.values.signature}
        maxLength={MAX_NAME_INPUT_LENGTH}
        required
        className={styles.input}
        aria-invalid={invalid || undefined}
        aria-describedby={cx(HINT_ID, invalid && errorId("signature"))}
      />
      <p id={HINT_ID} className={styles.hint}>
        {contract.labels.signatureHint}
      </p>
      <FieldError field="signature" state={state} labels={labels} />
    </div>
  );
}

/** مفتاحه نسخة العقد عند الاستدعاء: نص آخر بلا إعادة تحميل (كوبون لا يغيّر السعر) مربع جديد غير محدد. */
function ConsentBox({ contract, state, labels }: ContractFieldsProps) {
  const invalid = state.errors.contract !== undefined;
  return (
    <div className={styles.field}>
      <label className={styles.agreement}>
        <input
          id={FIELD_IDS.contract}
          type="checkbox"
          name="contractConsent"
          value="yes"
          defaultChecked={state.values.consentedVersion === contract.version}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId("contract") : undefined}
        />
        <span>{contract.labels.consent}</span>
      </label>
      <FieldError field="contract" state={state} labels={labels} />
    </div>
  );
}

/** العقد مفتوحًا داخل إطار يُمرَّر ويُطوى، ثم الاسم الكامل توقيعًا، ثم موافقة لا تُحدَّد مسبقًا. */
export function ContractFields(props: ContractFieldsProps) {
  const { contract } = props;
  return (
    <section aria-labelledby="contract-title" className={contractStyles.contract}>
      <h3 id="contract-title" className={styles.title}>
        {contract.title}
      </h3>
      <input type="hidden" name="contractVersion" value={contract.version} />
      <details open className={contractStyles.details}>
        <summary>{contract.labels.read}</summary>
        <div
          tabIndex={0}
          role="region"
          aria-label={contract.labels.read}
          className={contractStyles.text}
          data-testid="contract-text"
        >
          {contract.body}
        </div>
      </details>
      <a href={contract.href} target="_blank" rel="noopener" className={contractStyles.link}>
        {contract.labels.openPage}
      </a>
      <SignatureField {...props} />
      <ConsentBox key={contract.version} {...props} />
    </section>
  );
}
