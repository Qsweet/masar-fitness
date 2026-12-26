import { DIGITAL_ACCESS_DAYS, isDigitalAccessDays, money } from "@masar/domain";
import Link from "next/link";
import { planPath } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { moneyParts } from "@/i18n/format";
import { createDigitalTierAction } from "@/server/admin/actions/online-tiers";
import type { AdminDigitalOfferRow } from "@/server/admin/online/queries";
import styles from "@/app/admin/(panel)/online/online-admin.module.css";

/**
 * حقول مدد يلا ستارت (القرار 174): السعر وأيام الوصول لكل مدة، ومشاركة المحتوى، ونموذج مدة جديدة تنسخ
 * محتوى برنامج قائم. النشر والإخفاء وسجل النسخ من صفحة المنتج في شاشة الباقات.
 */
const t = getAdminDictionary().onlineTiers;

function daysLabel(days: number): string {
  return isDigitalAccessDays(days) ? t.days[days] : t.otherDays.replace("{days}", String(days));
}

function DaysSelect({ current }: { readonly current?: number }) {
  const options =
    current === undefined || isDigitalAccessDays(current)
      ? DIGITAL_ACCESS_DAYS
      : [current, ...DIGITAL_ACCESS_DAYS];
  return (
    <label className={styles.field}>
      <span>{t.accessDays}</span>
      <select name="accessDays" defaultValue={current} className={styles.select} required>
        {options.map((days) => (
          <option key={days} value={days}>
            {daysLabel(days)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** السعر والمدة للنسخة السارية ولمن يملك التغيير؛ لغيرهما قراءة، والمدة تُرسل كما هي. */
export function TierTermsFields({
  offer,
  canChange,
}: {
  readonly offer: AdminDigitalOfferRow;
  readonly canChange: boolean;
}) {
  const price = moneyParts(money(offer.priceMinor), "en").amount;
  if (!canChange) {
    return (
      <p className={styles.meta}>
        <input type="hidden" name="accessDays" value={offer.accessDays} />
        {t.price}: <bdi dir="ltr">{price}</bdi> · {t.accessDays}: {daysLabel(offer.accessDays)}
      </p>
    );
  }
  return (
    <>
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>{t.price}</span>
          <input
            name="price"
            inputMode="decimal"
            dir="ltr"
            defaultValue={price}
            className={styles.input}
            required
          />
        </label>
        <DaysSelect current={offer.accessDays} />
      </div>
      <p className={styles.meta}>{t.termsNote}</p>
    </>
  );
}

export function ShareContentField() {
  return (
    <label className={styles.meta}>
      <input type="checkbox" name="shareContent" value="1" defaultChecked /> {t.share}
      <br />
      {t.shareHint}
    </label>
  );
}

export function TierManageLink({ productId }: { readonly productId: string }) {
  return (
    <Link href={planPath(productId)} className={styles.meta}>
      {t.manage}
    </Link>
  );
}

function TextField({
  name,
  label,
  ltr = false,
  required = true,
}: {
  readonly name: string;
  readonly label: string;
  readonly ltr?: boolean;
  readonly required?: boolean;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        name={name}
        dir={ltr ? "ltr" : undefined}
        className={styles.input}
        required={required}
      />
    </label>
  );
}

/** `productId` يولَّد عند رسم الصفحة: الإرسال الثاني إعادة لا منتج ثانٍ. */
export function NewTierForm({
  offers,
  productId,
}: {
  readonly offers: readonly AdminDigitalOfferRow[];
  readonly productId: string;
}) {
  const sources = offers.filter((offer) => offer.isCurrent);
  if (sources.length === 0) {
    return null;
  }
  return (
    <article className={styles.card}>
      <div>
        <h2 className={styles.cardTitle}>{t.newTitle}</h2>
        <p className={styles.meta}>{t.newLead}</p>
      </div>
      <form action={createDigitalTierAction} className={styles.stack}>
        <input type="hidden" name="productId" value={productId} />
        <div className={styles.fieldsRow}>
          <label className={styles.field}>
            <span>{t.source}</span>
            <select name="sourceVersionId" className={styles.select} required>
              {sources.map((offer) => (
                <option key={offer.versionId} value={offer.versionId}>
                  {offer.productNameAr}
                </option>
              ))}
            </select>
          </label>
          <DaysSelect />
          <TextField name="price" label={t.price} ltr />
        </div>
        <div className={styles.fieldsRow}>
          <TextField name="nameAr" label={t.nameAr} />
          <TextField name="nameEn" label={t.nameEn} ltr />
          <TextField name="slug" label={t.slug} ltr />
        </div>
        <p className={styles.meta}>{t.slugHint}</p>
        <div className={styles.fieldsRow}>
          <TextField name="summaryAr" label={t.summaryAr} required={false} />
          <TextField name="summaryEn" label={t.summaryEn} ltr required={false} />
          <TextField name="sortOrder" label={t.sortOrder} ltr required={false} />
        </div>
        <div className={styles.actionsRow}>
          <button type="submit" className={styles.submitBtn}>
            {t.create}
          </button>
        </div>
      </form>
    </article>
  );
}
