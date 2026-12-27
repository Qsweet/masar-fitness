"use client";

import { SERVICE_PACKAGE_KINDS, type ServiceCategory } from "@masar/domain";
import { SERVICE_ROUTES } from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";
import {
  createServicePackageAction,
  saveServicePackageAction,
} from "@/server/admin/actions/services-packages";
import type { FormValues } from "@/server/admin/field-form";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  ReviewStep,
  useFieldForm,
  type FieldForm,
} from "../ui/field-form";
import { FieldRow, SelectField, TextAreaField, TextField } from "../ui/fields";
import { ButtonLink } from "../ui/kit";
import { Disclosure, PointList, SettingsSection, SettingsStack } from "../ui/section";

type Text = AdminDictionary["services"]["packages"];

const SUMMARY_ROWS = 2;

function bind(form: FieldForm, name: string) {
  return {
    id: `package-${name}`,
    name,
    defaultValue: form.value(name),
    error: form.errorOf(name),
  };
}

function IdentitySection({
  form,
  text,
  rehab,
}: {
  readonly form: FieldForm;
  readonly text: Text["form"];
  readonly rehab: boolean;
}) {
  const hint = rehab ? text.rehabHint : undefined;
  return (
    <SettingsSection title={text.identityTitle} description={text.identityLead}>
      <FieldRow>
        <TextField {...bind(form, "nameAr")} label={text.nameAr} hint={hint} lang="ar" />
        <TextField {...bind(form, "nameEn")} label={text.nameEn} lang="en" dir="ltr" />
      </FieldRow>
      <FieldRow>
        <TextAreaField
          {...bind(form, "summaryAr")}
          label={text.summaryAr}
          rows={SUMMARY_ROWS}
          lang="ar"
        />
        <TextAreaField
          {...bind(form, "summaryEn")}
          label={text.summaryEn}
          rows={SUMMARY_ROWS}
          lang="en"
          dir="ltr"
        />
      </FieldRow>
      <TextField
        {...bind(form, "sortOrder")}
        label={text.sortOrder}
        hint={text.sortOrderHint}
        inputMode="numeric"
      />
    </SettingsSection>
  );
}

function TermsSection({
  form,
  text,
  unit,
}: {
  readonly form: FieldForm;
  readonly text: Text["form"];
  readonly unit: Text["units"]["session"];
}) {
  const kinds = ["", ...SERVICE_PACKAGE_KINDS] as const;
  return (
    <SettingsSection title={text.termsTitle} description={text.termsLead}>
      <SelectField
        {...bind(form, "packageKind")}
        label={text.packageKind}
        options={kinds.map((value) => ({ value, label: text.kinds[value] }))}
      />
      <FieldRow>
        <TextField
          {...bind(form, "sessions")}
          label={unit.paid}
          hint={text.sessionsHint}
          inputMode="numeric"
        />
        <TextField
          {...bind(form, "freeSessions")}
          label={unit.free}
          hint={text.freeSessionsHint}
          inputMode="numeric"
        />
      </FieldRow>
      <TextField
        {...bind(form, "daysPerWeek")}
        label={text.daysPerWeek}
        hint={text.daysPerWeekHint}
        inputMode="numeric"
      />
      <FieldRow>
        <TextField
          {...bind(form, "validityDays")}
          label={text.validityDays}
          hint={text.validityHint}
          inputMode="numeric"
        />
        <TextField {...bind(form, "sessionMinutes")} label={unit.length} inputMode="numeric" />
      </FieldRow>
    </SettingsSection>
  );
}

/** السعر يكتبه المالك وحده. أسعار الكتالوج تذكير بجانب الحقل، ولا تملؤه. */
function PriceSection({
  form,
  text,
  category,
}: {
  readonly form: FieldForm;
  readonly text: Text;
  readonly category: ServiceCategory;
}) {
  const { basePrices } = text;
  return (
    <SettingsSection title={text.form.priceTitle} description={text.form.priceLead}>
      <TextField
        {...bind(form, "price")}
        label={text.form.price}
        hint={text.form.priceHint}
        inputMode="decimal"
      />
      <Disclosure summary={basePrices.title} testId="base-prices">
        <p className={formStyles.hint}>{basePrices.lead}</p>
        <PointList lines={basePrices[category]} />
      </Disclosure>
    </SettingsSection>
  );
}

interface PackageFormProps {
  /** فارغ = باقة جديدة. */
  readonly lockToken: string | null;
  readonly productId: string;
  readonly category: ServiceCategory;
  readonly values: FormValues;
  readonly text: Text;
  readonly errors: Readonly<Record<string, string>>;
}

export function PackageForm(props: PackageFormProps) {
  const { lockToken, productId, category, values, text, errors } = props;
  const action = lockToken === null ? createServicePackageAction : saveServicePackageAction;
  const form = useFieldForm(action, values, errors);
  return (
    <form action={form.formAction} className={formStyles.formStack} noValidate>
      <FormTop form={form} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="lockToken" value={lockToken ?? ""} />
      {form.state.step === "confirm" ? (
        <ReviewStep form={form} labels={text.review} />
      ) : (
        <>
          <input type="hidden" name="category" value={category} />
          <div key={form.state.stamp}>
            <SettingsStack>
              <IdentitySection form={form} text={text.form} rehab={category === "rehab"} />
              <TermsSection
                form={form}
                text={text.form}
                unit={category === "personal_training" ? text.units.class : text.units.session}
              />
              <PriceSection form={form} text={text} category={category} />
            </SettingsStack>
          </div>
          <FormFooter form={form}>
            <FormButton form={form} intent="save">
              {lockToken === null ? text.form.create : text.form.save}
            </FormButton>
            <ButtonLink href={SERVICE_ROUTES.packages} variant="ghost">
              {text.form.cancel}
            </ButtonLink>
          </FormFooter>
        </>
      )}
    </form>
  );
}
