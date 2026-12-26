"use client";

import { SERVICE_ROUTES } from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";
import { createServiceSlotsAction } from "@/server/admin/actions/services-schedule";
import { NEW_SLOT_VALUES } from "@/server/admin/services/slot-form";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldForm,
} from "../ui/field-form";
import { DateField, FieldRow, SelectField, TextField } from "../ui/fields";
import { ButtonLink } from "../ui/kit";
import { SettingsSection, SettingsStack } from "../ui/section";

function bind(form: FieldForm, name: string) {
  return { id: `slot-${name}`, name, defaultValue: form.value(name), error: form.errorOf(name) };
}

/** موعد أو سلسلة أسبوعية. عدد الأماكن فارغ دائمًا: يكتبه المالك لكل موعد. */
export function SlotForm({
  coaches,
  text,
  errors,
}: {
  readonly coaches: readonly { readonly value: string; readonly label: string }[];
  readonly text: AdminDictionary["serviceDesk"]["schedule"]["form"];
  readonly errors: Readonly<Record<string, string>>;
}) {
  const form = useFieldForm(createServiceSlotsAction, NEW_SLOT_VALUES, errors);
  return (
    <form action={form.formAction} className={formStyles.formStack} noValidate>
      <FormTop form={form} />
      <div key={form.state.stamp}>
        <SettingsStack>
          <SettingsSection title={text.whenTitle} description={text.whenLead}>
            <SelectField
              {...bind(form, "coachId")}
              label={text.coach}
              options={[{ value: "", label: text.chooseCoach }, ...coaches]}
            />
            <FieldRow>
              <DateField {...bind(form, "startsAt")} label={text.startsAt} withTime />
              <TextField {...bind(form, "minutes")} label={text.minutes} inputMode="numeric" />
            </FieldRow>
          </SettingsSection>
          <SettingsSection title={text.seatsTitle} description={text.seatsLead}>
            <FieldRow>
              <TextField
                {...bind(form, "capacity")}
                label={text.capacity}
                hint={text.capacityHint}
                inputMode="numeric"
              />
              <TextField
                {...bind(form, "weeks")}
                label={text.weeks}
                hint={text.weeksHint}
                inputMode="numeric"
              />
            </FieldRow>
          </SettingsSection>
        </SettingsStack>
      </div>
      <FormFooter form={form}>
        <FormButton form={form} intent="save">
          {text.submit}
        </FormButton>
        <ButtonLink href={SERVICE_ROUTES.schedule} variant="ghost">
          {text.cancel}
        </ButtonLink>
      </FormFooter>
    </form>
  );
}
