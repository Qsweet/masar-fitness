import {
  OFFER_BENEFIT_KINDS,
  OFFER_ELIGIBILITY_TIERS,
  OFFER_QUOTA_PERIODS,
  OFFER_REDEMPTION_MODES,
} from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { FieldRow, SelectField, TextField } from "../ui/fields";
import { SettingsSection } from "../ui/section";

type Text = AdminDictionary["partners"];
interface Option {
  readonly value: string;
  readonly label: string;
}

const MAX_TEXT_LENGTH = 200;
const MAX_BADGE_LENGTH = 40;
const MAX_CODE_LENGTH = 40;

interface OfferIdentityProps {
  readonly text: Text["newOffer"];
  readonly options: readonly Option[];
  /** الشريك المختار مسبقًا حين يأتي الموظف من بطاقته. */
  readonly chosenId: string | undefined;
}

/** ما يقرؤه العضو في بطاقة العرض: الشريك والعنوان والشارة والوصف. */
export function OfferIdentityFields({ text, options, chosenId }: OfferIdentityProps) {
  return (
    <SettingsSection title={text.section} description={text.sectionLead}>
      <SelectField
        id="offer-partner"
        name="partnerId"
        label={text.partner}
        {...(chosenId === undefined ? {} : { defaultValue: chosenId })}
        options={options}
      />
      <FieldRow>
        <TextField
          id="offer-title"
          name="titleAr"
          label={text.offerTitle}
          hint={text.offerTitleHint}
          maxLength={MAX_TEXT_LENGTH}
          autoComplete="off"
          required
        />
        <TextField
          id="offer-badge"
          name="benefitLabelAr"
          label={text.badge}
          hint={text.badgeHint}
          maxLength={MAX_BADGE_LENGTH}
          autoComplete="off"
          required
        />
      </FieldRow>
      <TextField
        id="offer-subtitle"
        name="subtitleAr"
        label={text.subtitle}
        hint={text.subtitleHint}
        maxLength={MAX_TEXT_LENGTH}
        autoComplete="off"
      />
    </SettingsSection>
  );
}

function labelled<T extends string>(values: readonly T[], labels: Readonly<Record<T, string>>) {
  return values.map((value) => ({ value, label: labels[value] }));
}

/** من يستفيد، وكم مرة، وكيف يثبت الشريك الاستفادة. القيم من المجال وأسماؤها من القاموس. */
export function OfferRuleFields({ partners }: { readonly partners: Text }) {
  const text = partners.newOffer;
  return (
    <SettingsSection title={text.rulesSection} description={text.rulesLead}>
      <FieldRow>
        <SelectField
          id="offer-kind"
          name="benefitKind"
          label={text.kind}
          options={labelled(OFFER_BENEFIT_KINDS, partners.benefitKinds)}
        />
        <SelectField
          id="offer-mode"
          name="redemptionMode"
          label={text.mode}
          defaultValue="qr_voucher"
          options={labelled(OFFER_REDEMPTION_MODES, partners.modes)}
        />
      </FieldRow>
      <FieldRow>
        <SelectField
          id="offer-tier"
          name="eligibilityTier"
          label={text.tier}
          options={labelled(OFFER_ELIGIBILITY_TIERS, partners.tiers)}
        />
        <SelectField
          id="offer-quota"
          name="quotaPeriod"
          label={text.quota}
          defaultValue="monthly"
          options={labelled(OFFER_QUOTA_PERIODS, partners.quotas)}
        />
      </FieldRow>
      <TextField
        id="offer-shared-code"
        name="sharedCode"
        label={text.sharedCode}
        hint={text.sharedCodeHint}
        dir="ltr"
        maxLength={MAX_CODE_LENGTH}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
    </SettingsSection>
  );
}
