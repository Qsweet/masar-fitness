import { getSiteContent } from "@/server/content/site-content";
import { toPlanViews, type PlanView } from "@/components/plans/plan-view";
import { ButtonLink } from "@/components/ui/button-link";
import { cx } from "@/lib/cx";
import { OfferExpiry } from "@/components/plans/offer-expiry";
import {
  BasePrice,
  derivedClass,
  NowLabel,
  offerScope,
  WasPrice,
} from "@/components/plans/was-price";
import { Price } from "@/components/ui/price";
import { ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { CatalogUnavailableError, getMembershipPlans } from "@/server/catalog";
import { directInstallments } from "@/server/installments";
import styles from "./membership-recommendation.module.css";

/** هذا العرض لا يحمل زر شراء (رابطه لصفحة الاشتراكات)، فلا يعتمد على علم الشراء. */
const NO_PURCHASE_LINK = false;
/** تابي وتمارا في صفحة الشراء وحدها؛ تقسيط النادي يُذكر هنا حين يُفتح. */
const NO_PROVIDERS = { tabby: false, tamara: false } as const;

interface Props {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** باقة بعينها يربطها المقال؛ غائبة أو غير معروضة للبيع: الأوفر شهريًا */
  readonly planSlug?: string | undefined;
}

/** الكتالوج الحي، أو قائمة فارغة إن تعذرت القراءة: المقال يبقى مقروءًا والعطل مسجَّل في catalog.ts. */
async function livePlans() {
  try {
    return await getMembershipPlans();
  } catch (error) {
    if (error instanceof CatalogUnavailableError) {
      return [];
    }
    throw error;
  }
}

/**
 * سعر التوصية. مع عرض تلقائي (القرار 167): سعر القائمة مشطوبًا ثم المحصَّل، ويعود سعر القائمة عند نهاية
 * العرض والصفحة مفتوحة (`OfferExpiry`).
 */
function RecommendedPrice({ plan }: { readonly plan: PlanView }) {
  const { offer } = plan;
  const derived = derivedClass(offer);
  return (
    <>
      {offer === undefined ? null : <WasPrice offer={offer} />}
      <p className={derived}>
        <NowLabel offer={offer} />
        <Price parts={plan.price} className={styles.price} unitClassName={styles.unit} />
      </p>
      {offer === undefined ? null : (
        <BasePrice offer={offer} className={styles.price} unitClassName={styles.unit} />
      )}
      <p className={styles.detail}>{plan.durationText}</p>
      {plan.monthlyText === undefined ? null : (
        <p className={cx(styles.detail, derived)}>{plan.monthlyText}</p>
      )}
      {plan.directText === undefined ? null : (
        <p className={cx(styles.direct, derived)}>{plan.directText}</p>
      )}
      {offer?.timer === undefined ? null : <OfferExpiry view={offer.timer} />}
    </>
  );
}

/**
 * توصية داخل المقال مربوطة بالكتالوج (PRODUCT_SPEC §7): السعر الحي للباقة المحددة أو الأوفر شهريًا
 * محسوبًا على الخادم، ورابط صفحة الباقة أو المقارنة. لا شيء يُعرض إن لم يكن اشتراك معروضًا للبيع. لا سعر مكتوب هنا.
 */
export async function MembershipRecommendation({ locale, dictionary, planSlug }: Props) {
  const { settings } = await getSiteContent(locale);
  const plans = await livePlans();
  const views = toPlanViews(plans, locale, NO_PURCHASE_LINK, settings["club.contact"], {
    ...NO_PROVIDERS,
    direct: await directInstallments(plans[0]?.slug),
  });
  const linked = views.find((view) => view.slug === planSlug);
  const plan = linked ?? views.find((view) => view.isBestValue) ?? views[0];
  if (plan === undefined) {
    return null;
  }
  const { blog } = dictionary;
  const title = plan.isBestValue ? fill(blog.recommendationTitle, { plan: plan.name }) : plan.name;
  return (
    <aside
      className={cx(styles.box, plan.offer !== undefined && offerScope)}
      aria-label={blog.recommendationLabel}
    >
      <p className={styles.label}>{blog.recommendationLabel}</p>
      <p className={styles.title}>{title}</p>
      <RecommendedPrice plan={plan} />
      <div className={styles.action}>
        <ButtonLink
          href={linked?.href ?? localizedPath(locale, ROUTES.memberships)}
          variant="primary"
        >
          {linked === undefined ? blog.recommendationAction : blog.recommendationPlanAction}
        </ButtonLink>
      </div>
    </aside>
  );
}
