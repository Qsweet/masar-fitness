import { COMPLAINT_CATEGORIES } from "@masar/domain";
import { COMPLAINT_LIMITS_TEXT as MAX } from "@/config/complaints";
import type { Dictionary } from "@/i18n/dictionaries";
import type { ComplaintField, ComplaintFormState } from "@/server/complaints/form-state";
import styles from "../checkout/fields.module.css";
import { ComplaintFieldBox, fieldProps } from "./field";

const DESCRIPTION_ROWS = 7;

interface FieldsProps {
  readonly state: ComplaintFormState;
  readonly copy: Dictionary["complaints"];
}

/** التسمية والتلميح والخطأ لحقل واحد من القاموس والحالة. */
function fieldText({ state, copy }: FieldsProps, field: ComplaintField, hint?: string) {
  const code = state.errors[field];
  return { field, hint, error: code === undefined ? undefined : copy.errors[code] };
}

function RequestFields(props: FieldsProps) {
  const { state, copy } = props;
  const category = fieldText(props, "category");
  const description = fieldText(props, "description", copy.form.descriptionHint);
  return (
    <>
      <ComplaintFieldBox {...category} label={copy.form.category}>
        {/* المفتاح: React يعيد القائمة إلى أول قيمة لها بعد الإرسال ما لم تُركَّب من جديد */}
        <select
          key={state.values.category}
          {...fieldProps(category)}
          defaultValue={state.values.category}
          required
        >
          <option value="" disabled>
            {copy.form.categoryPlaceholder}
          </option>
          {COMPLAINT_CATEGORIES.map((code) => (
            <option key={code} value={code}>
              {copy.categories[code]}
            </option>
          ))}
        </select>
      </ComplaintFieldBox>
      <ComplaintFieldBox {...description} label={copy.form.description}>
        <textarea
          {...fieldProps(description)}
          defaultValue={state.values.description}
          rows={DESCRIPTION_ROWS}
          maxLength={MAX.description}
          required
        />
      </ComplaintFieldBox>
    </>
  );
}

function PersonFields(props: FieldsProps) {
  const { state, copy } = props;
  const name = fieldText(props, "name");
  const mobile = fieldText(props, "mobile", copy.form.mobileHint);
  return (
    <>
      <ComplaintFieldBox {...name} label={copy.form.name}>
        <input
          {...fieldProps(name)}
          defaultValue={state.values.name}
          autoComplete="name"
          maxLength={MAX.name}
          required
        />
      </ComplaintFieldBox>
      <ComplaintFieldBox {...mobile} label={copy.form.mobile}>
        <input
          {...fieldProps(mobile)}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          defaultValue={state.values.mobile}
          maxLength={MAX.mobile}
          required
        />
      </ComplaintFieldBox>
    </>
  );
}

function OptionalFields(props: FieldsProps) {
  const { state, copy } = props;
  const email = fieldText(props, "email");
  const related = fieldText(props, "relatedNumber");
  return (
    <>
      <ComplaintFieldBox {...email} label={copy.form.email}>
        <input
          {...fieldProps(email)}
          type="email"
          inputMode="email"
          autoComplete="email"
          dir="ltr"
          defaultValue={state.values.email}
          maxLength={MAX.email}
        />
      </ComplaintFieldBox>
      <ComplaintFieldBox {...related} label={copy.form.relatedNumber}>
        <input
          {...fieldProps(related)}
          autoComplete="off"
          dir="ltr"
          defaultValue={state.values.relatedNumber}
          maxLength={MAX.relatedNumber}
        />
      </ComplaintFieldBox>
    </>
  );
}

export function ComplaintFields(props: FieldsProps) {
  return (
    <>
      <RequestFields {...props} />
      <div className={styles.twoCol}>
        <PersonFields {...props} />
        <OptionalFields {...props} />
      </div>
    </>
  );
}
