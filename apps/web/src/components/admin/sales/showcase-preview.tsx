import { OfferCard } from "@/components/offers/offer-card";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import type { ShowcasePreview } from "@/server/admin/sales/showcase-view";
import salesStyles from "./sales.module.css";
import styles from "./showcase.module.css";

/**
 * معاينة عرض الواجهة: `OfferCard` العام نفسه بنموذج عرضه نفسه، بلغتيه، على أرضية الموقع. `inert`: يُرى
 * ولا يُنقر ولا يأخذ تركيزًا.
 */
export function ShowcasePreviewStage({
  previews,
  state,
  dictionary,
}: {
  readonly previews: readonly ShowcasePreview[];
  readonly state: string;
  readonly dictionary: AdminDictionary;
}) {
  return (
    <>
      <p className={styles.stateNote}>
        {fill(dictionary.sales.showcase.preview.stateNote, { state })}
      </p>
      <div className={salesStyles.previewStage} data-testid="showcase-preview">
        {previews.map(({ locale, view, labels }) => (
          <div
            key={locale}
            className={styles.previewOffer}
            lang={locale}
            dir={locale === "ar" ? "rtl" : "ltr"}
          >
            <p className={salesStyles.previewLocale}>{dictionary.content.locales[locale]}</p>
            <div inert>
              <OfferCard offer={view} labels={labels} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
