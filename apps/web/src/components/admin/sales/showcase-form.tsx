"use client";

import type { AdminDictionary } from "@/i18n/admin";
import type { FormValues } from "@/server/admin/field-form";
import { SHOWCASE_FIELDS } from "@/server/admin/sales/showcase-form-names";
import type { AssetOption } from "../slider/types";
import {
  FormButton,
  FormFooter,
  FormTop,
  formStyles,
  useFieldForm,
  type FieldFormAction,
} from "../ui/field-form";
import { SettingsStack } from "../ui/section";
import {
  ActionSection,
  ImageSection,
  TextsSection,
  TimingSection,
  type ShowcaseChoice,
} from "./showcase-form-sections";
import salesStyles from "./sales.module.css";
import styles from "./showcase.module.css";

interface ShowcaseFormProps {
  readonly action: FieldFormAction;
  /** فارغ لعرض جديد. */
  readonly id: string;
  readonly lockToken: string;
  readonly values: FormValues;
  readonly assets: readonly AssetOption[];
  readonly products: readonly ShowcaseChoice[];
  readonly promotions: readonly ShowcaseChoice[];
  readonly canEdit: boolean;
  readonly dictionary: AdminDictionary;
}

/**
 * نموذج عرض الواجهة (القرار 116) بعدّة النماذج v2: أقسام بعمودين وشريط الحفظ. Server Action بنموذج HTML
 * يعمل بلا JavaScript، وما كُتب يعود عند الرفض بخطأ كل حقل بجانبه. لا حقل سعر: السعر من الباقة.
 */
export function ShowcaseForm(props: ShowcaseFormProps) {
  const { dictionary, canEdit } = props;
  const labels = dictionary.sales.showcase;
  const form = useFieldForm(props.action, props.values, dictionary.errors);
  const shared = { form, labels, locales: dictionary.content.locales };
  const linked = form.value(SHOWCASE_FIELDS.promotionId) !== "";
  return (
    <form
      action={form.formAction}
      className={formStyles.form}
      noValidate
      data-testid="showcase-form"
    >
      <FormTop form={form} />
      <input type="hidden" name={SHOWCASE_FIELDS.id} value={props.id} />
      <input type="hidden" name={SHOWCASE_FIELDS.lockToken} value={props.lockToken} />
      <fieldset key={form.state.stamp} className={styles.fields} disabled={!canEdit}>
        <SettingsStack>
          <TextsSection {...shared} />
          <ImageSection {...shared} assets={props.assets} slider={dictionary.slider} />
          <ActionSection {...shared} products={props.products} promotions={props.promotions} />
          <TimingSection {...shared} linked={linked} />
        </SettingsStack>
      </fieldset>
      {canEdit ? (
        <FormFooter form={form}>
          <FormButton form={form} intent="save">
            {props.id === "" ? labels.form.create : labels.form.save}
          </FormButton>
          <span className={salesStyles.note}>{labels.form.saveNote}</span>
        </FormFooter>
      ) : (
        <p className={salesStyles.note}>{labels.form.readOnly}</p>
      )}
    </form>
  );
}
