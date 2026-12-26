"use client";

import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { saveCoachHoursAction } from "@/server/admin/actions/services-coaches";
import type { FormValues } from "@/server/admin/field-form";
import { ALL_FROM, ALL_TO, hourField } from "@/server/admin/services/time-fields";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldForm,
} from "../ui/field-form";
import { FieldGroup, FieldRow, TextField } from "../ui/fields";
import { SettingsSection, SettingsStack } from "../ui/section";
import styles from "./services.module.css";

type Text = AdminDictionary["services"]["coaches"]["hours"];

function TimeRow({
  form,
  names,
  legend,
  hint,
  text,
}: {
  readonly form: FieldForm;
  readonly names: readonly [from: string, to: string];
  readonly legend: string;
  readonly hint?: string;
  readonly text: Text;
}) {
  const [from, to] = names;
  return (
    <FieldGroup legend={legend} hint={hint} error={form.errorOf(from)}>
      <FieldRow>
        <TextField
          id={`hours-${from}`}
          name={from}
          type="time"
          label={text.from}
          defaultValue={form.value(from)}
        />
        <TextField
          id={`hours-${to}`}
          name={to}
          type="time"
          label={text.to}
          defaultValue={form.value(to)}
        />
      </FieldRow>
    </FieldGroup>
  );
}

interface HoursFormProps {
  readonly target: { readonly id: string; readonly updatedAt: string };
  readonly periods: number;
  readonly values: FormValues;
  readonly text: Text;
  readonly days: readonly string[];
  readonly errors: Readonly<Record<string, string>>;
}

/** ساعات المدرب: وقت واحد لكل الأيام، أو كل يوم بفترتيه. الوقت الأصغر من بدايته بعد منتصف الليل. */
export function HoursForm({ target, periods, values, text, days, errors }: HoursFormProps) {
  const form = useFieldForm(saveCoachHoursAction, values, errors);
  return (
    <form
      action={form.formAction}
      className={formStyles.formStack}
      noValidate
      data-testid="hours-form"
    >
      <FormTop form={form} />
      <input type="hidden" name="coachId" value={target.id} />
      <input type="hidden" name="updatedAt" value={target.updatedAt} />
      <div key={form.state.stamp}>
        <SettingsStack>
          <SettingsSection title={text.title} description={text.lead}>
            <TimeRow
              form={form}
              names={[ALL_FROM, ALL_TO]}
              legend={text.all}
              hint={text.allHint}
              text={text}
            />
            <p className={styles.note}>{text.dayHint}</p>
            {days.map((day, weekday) => (
              <div key={day} className={styles.dayHours}>
                {Array.from({ length: periods }, (_, period) => (
                  <TimeRow
                    key={period}
                    form={form}
                    names={[hourField("from", weekday, period), hourField("to", weekday, period)]}
                    legend={fill(text.day, { day, index: String(period + 1) })}
                    text={text}
                  />
                ))}
              </div>
            ))}
          </SettingsSection>
        </SettingsStack>
      </div>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {text.save}
        </FormButton>
      </FormFooter>
    </form>
  );
}
