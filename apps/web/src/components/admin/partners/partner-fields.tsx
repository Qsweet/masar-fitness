import { PARTNER_CATEGORIES, PARTNER_PIN_MAX_LENGTH, PARTNER_PIN_MIN_LENGTH } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { FieldRow, SelectField, TextField } from "../ui/fields";
import { SettingsSection } from "../ui/section";

type Text = AdminDictionary["partners"];

const MAX_TEXT_LENGTH = 200;
const MAX_SLUG_LENGTH = 60;

/** ما يظهر من الشريك لعضو النادي في المتجر: الاسم والتصنيف والمدينة والموقع. */
export function PartnerIdentityFields({ partners }: { readonly partners: Text }) {
  const text = partners.newPartner;
  const categories = PARTNER_CATEGORIES.map((value) => ({
    value,
    label: partners.categories[value],
  }));
  return (
    <SettingsSection title={text.section} description={text.sectionLead}>
      <FieldRow>
        <TextField
          id="partner-name"
          name="nameAr"
          label={text.name}
          maxLength={MAX_TEXT_LENGTH}
          autoComplete="off"
          required
        />
        <TextField
          id="partner-slug"
          name="slug"
          label={text.slug}
          hint={text.slugHint}
          dir="ltr"
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          maxLength={MAX_SLUG_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </FieldRow>
      <FieldRow>
        <SelectField
          id="partner-category"
          name="category"
          label={text.category}
          options={categories}
        />
        <TextField
          id="partner-city"
          name="cityAr"
          label={text.city}
          maxLength={MAX_TEXT_LENGTH}
          required
        />
      </FieldRow>
      <TextField
        id="partner-website"
        name="websiteUrl"
        type="url"
        label={text.website}
        hint={text.websiteHint}
        dir="ltr"
        inputMode="url"
        maxLength={MAX_TEXT_LENGTH}
        autoComplete="off"
      />
    </SettingsSection>
  );
}

/** رمز دخول بوابة الشريك ونسبة عمولته. النسبة تُكتب مئوية ويحوّلها الخادم إلى نقاط أساس. */
export function PartnerAccessFields({ text }: { readonly text: Text["newPartner"] }) {
  return (
    <SettingsSection title={text.accessSection} description={text.accessLead}>
      <FieldRow>
        <TextField
          id="partner-pin"
          name="portalPin"
          label={text.pin}
          hint={text.pinHint}
          dir="ltr"
          minLength={PARTNER_PIN_MIN_LENGTH}
          maxLength={PARTNER_PIN_MAX_LENGTH}
          autoComplete="off"
        />
        <TextField
          id="partner-commission"
          name="commissionPercent"
          label={text.commission}
          hint={text.commissionHint}
          dir="ltr"
          inputMode="decimal"
          pattern="\d{1,3}(\.\d{1,2})?"
          defaultValue="0"
          autoComplete="off"
        />
      </FieldRow>
    </SettingsSection>
  );
}
