"use client";

import type { ContentLocale } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import {
  CHECKED,
  SHOWCASE_FIELDS,
  showcaseTextName,
  type ShowcaseTextField,
} from "@/server/admin/sales/showcase-form-names";
import { ImagePicker } from "../slider/image-picker";
import type { AssetOption } from "../slider/types";
import type { FieldForm } from "../ui/field-form";
import { CheckboxField, DateField, FieldRow, SelectField, TextField } from "../ui/fields";
import { SettingsSection } from "../ui/section";

export type ShowcaseLabels = AdminDictionary["sales"]["showcase"];

export interface ShowcaseChoice {
  readonly value: string;
  readonly label: string;
}

export interface SectionProps {
  readonly form: FieldForm;
  readonly labels: ShowcaseLabels;
  readonly locales: Readonly<Record<ContentLocale, string>>;
}

const LOCALES: readonly ContentLocale[] = ["ar", "en"];
const LATIN = { dir: "ltr", autoComplete: "off", inputMode: "numeric" } as const;

function bind(form: FieldForm, name: string) {
  return {
    id: `showcase-${name.replace(".", "-")}`,
    name,
    defaultValue: form.value(name),
    error: form.errorOf(name),
  };
}

function LocalizedRow(
  props: SectionProps & { field: ShowcaseTextField; label: string; hint?: string },
) {
  const { form, locales, field, label, hint } = props;
  return (
    <FieldRow>
      {LOCALES.map((locale) => (
        <TextField
          key={locale}
          {...bind(form, showcaseTextName(field, locale))}
          label={`${label} (${locales[locale]})`}
          hint={hint}
          lang={locale}
          dir={locale === "ar" ? "rtl" : "ltr"}
        />
      ))}
    </FieldRow>
  );
}

export function TextsSection(props: SectionProps) {
  const text = props.labels.form;
  return (
    <SettingsSection title={text.textsTitle} description={text.textsLead}>
      <LocalizedRow {...props} field="title" label={text.title} />
      <LocalizedRow {...props} field="description" label={text.description} />
      <LocalizedRow {...props} field="badge" label={text.badge} hint={text.badgeHint} />
    </SettingsSection>
  );
}

export function ImageSection({
  form,
  labels,
  assets,
  slider,
}: SectionProps & { assets: readonly AssetOption[]; slider: AdminDictionary["slider"] }) {
  const text = labels.form;
  return (
    <SettingsSection title={text.imageTitle} description={text.imageLead}>
      <ImagePicker
        name={SHOWCASE_FIELDS.imageId}
        legend={text.imageTitle}
        hint={text.imageLead}
        assets={assets}
        value={form.value(SHOWCASE_FIELDS.imageId)}
        error={form.errorOf(SHOWCASE_FIELDS.imageId)}
        noneLabel={text.noImage}
        text={slider}
      />
    </SettingsSection>
  );
}

interface ActionProps extends SectionProps {
  readonly products: readonly ShowcaseChoice[];
  readonly promotions: readonly ShowcaseChoice[];
}

export function ActionSection(props: ActionProps) {
  const { form, labels } = props;
  const text = labels.form;
  const kinds = Object.entries(labels.ctaKinds).map(([value, label]) => ({ value, label }));
  return (
    <SettingsSection title={text.actionTitle} description={text.actionLead}>
      <SelectField {...bind(form, SHOWCASE_FIELDS.cta)} label={text.cta} options={kinds} />
      <FieldRow>
        <SelectField
          {...bind(form, SHOWCASE_FIELDS.productId)}
          label={text.product}
          hint={text.productHint}
          options={[{ value: "", label: text.productNone }, ...props.products]}
        />
        <SelectField
          {...bind(form, SHOWCASE_FIELDS.promotionId)}
          label={text.promotion}
          hint={text.promotionHint}
          options={[{ value: "", label: text.promotionNone }, ...props.promotions]}
        />
      </FieldRow>
      <LocalizedRow
        {...props}
        field="whatsappMessage"
        label={text.whatsappMessage}
        hint={text.whatsappHint}
      />
      <CheckboxField
        id="showcase-showPrice"
        name={SHOWCASE_FIELDS.showPrice}
        value={CHECKED}
        defaultChecked={form.value(SHOWCASE_FIELDS.showPrice) === CHECKED}
        label={text.showPrice}
        hint={form.errorOf(SHOWCASE_FIELDS.showPrice) ?? text.showPriceHint}
      />
      <TextField
        {...bind(form, SHOWCASE_FIELDS.groupSize)}
        {...LATIN}
        label={text.groupSize}
        hint={text.groupSizeHint}
      />
    </SettingsSection>
  );
}

export function TimingSection({ form, labels, linked }: SectionProps & { linked: boolean }) {
  const text = labels.form;
  return (
    <SettingsSection title={text.timingTitle} description={text.timingLead}>
      {linked ? <p data-testid="showcase-linked-note">{text.linkedNote}</p> : null}
      <FieldRow>
        <DateField {...bind(form, SHOWCASE_FIELDS.startsAt)} label={text.startsAt} withTime />
        <DateField
          {...bind(form, SHOWCASE_FIELDS.endsAt)}
          label={text.endsAt}
          hint={text.endsAtHint}
          withTime
        />
      </FieldRow>
      <TextField
        {...bind(form, SHOWCASE_FIELDS.sortOrder)}
        {...LATIN}
        label={text.sortOrder}
        hint={text.sortOrderHint}
      />
      <CheckboxField
        id="showcase-visible"
        name={SHOWCASE_FIELDS.visible}
        value={CHECKED}
        defaultChecked={form.value(SHOWCASE_FIELDS.visible) === CHECKED}
        label={text.visible}
      />
    </SettingsSection>
  );
}
