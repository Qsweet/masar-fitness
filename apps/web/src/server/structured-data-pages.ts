import type { ServiceOffering } from "@masar/db";
import { majorAmount, type MembershipPass, type MembershipPlan, type Money } from "@masar/domain";
import { validUntil } from "@/components/offers/offer-view";
import { articlePath, planPath } from "@/config/routes";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import type { Crumb } from "@/content/blog/crumbs";
import type { BlogPerson } from "@/content/blog/types";
import type { JsonObject } from "./json-ld";
import {
  absolute,
  breadcrumbNode,
  CONTEXT,
  ids,
  organizationNode,
  personNode,
  websiteNode,
  type SiteIdentity,
} from "./structured-data";

/**
 * البيانات المنظَّمة للصفحات الداخلية غير المقالات (القرار 102): كل صفحة WebPage جزء من الموقع بمسار
 * تنقلها، والاشتراكات قائمة (ItemList) بترتيب العرض، والباقة منتج بعرض واحد (Product ← Offer) سعره
 * من الخادم. الحقول مطابقة لوثائق Google (قراءة 2026-11-28):
 * - Breadcrumb: `itemListElement` بـ`position` و`name` و`item` لكل عنصر.
 * - Product snippet: `name` و`offers` مطلوبان؛ في Offer السعر `price` مطلوب، و`priceCurrency`
 *   و`availability` موصى بهما. لا `aggregateRating` ولا `review` (القرار 49): تحذير غير حرج متوقع.
 * - Carousel (صفحة ملخص): `ListItem` بـ`position` و`url`.
 */
export interface PageInput {
  /** مسار الصفحة بلا لغة */
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** مسار التنقل من الرئيسية إلى الصفحة نفسها */
  readonly crumbs: readonly Crumb[];
}

const IN_STOCK = "https://schema.org/InStock";

function pageNode(
  identity: SiteIdentity,
  page: PageInput,
  type: "WebPage" | "CollectionPage" | "ProfilePage",
  extra: JsonObject = {},
): { readonly node: JsonObject; readonly breadcrumbId: string } {
  const url = absolute(identity, page.path);
  const breadcrumbId = `${url}#breadcrumb`;
  return {
    breadcrumbId,
    node: {
      "@type": type,
      "@id": `${url}#webpage`,
      url,
      name: page.title,
      description: page.description,
      inLanguage: identity.locale,
      isPartOf: { "@id": ids(identity.origin).website },
      breadcrumb: { "@id": breadcrumbId },
      ...extra,
    },
  };
}

function graphOf(
  identity: SiteIdentity,
  page: PageInput,
  type: "WebPage" | "CollectionPage" | "ProfilePage",
  extra: JsonObject = {},
  more: readonly JsonObject[] = [],
): JsonObject {
  const { node, breadcrumbId } = pageNode(identity, page, type, extra);
  return {
    "@context": CONTEXT,
    "@graph": [
      node,
      websiteNode(identity),
      organizationNode(identity),
      breadcrumbNode(identity, breadcrumbId, page.crumbs),
      ...more,
    ],
  };
}

/** صفحة داخلية (الأداة، الخصوصية، الموقع): WebPage ومسار تنقلها، وما تصفه من كيانات إن وُجد. */
export function pageGraph(
  identity: SiteIdentity,
  page: PageInput,
  nodes: readonly JsonObject[] = [],
): JsonObject {
  const [main] = nodes;
  const extra = main === undefined ? {} : { mainEntity: { "@id": main["@id"] ?? null } };
  return graphOf(identity, page, "WebPage", extra, nodes);
}

/**
 * خدمة النادي (تدريب شخصي، تأهيل، سباحة): مقدّمها النادي ومنطقتها بريدة. ولكل باقة تُباع الآن `Offer` بسعرها
 * المعلن لغير المشترك، ولا نوع
 * طبي للتأهيل: هو تدريب رياضي لا علاج.
 */
export function serviceNode(
  identity: SiteIdentity,
  service: { readonly path: string; readonly name: string; readonly description: string },
  city: string,
  offerings: readonly Pick<ServiceOffering, "slug" | "name" | "price">[] = [],
): JsonObject {
  const url = absolute(identity, service.path);
  const offers = offerings.map(({ slug, name, price }) => ({
    "@type": "Offer",
    "@id": `${url}#package-${slug}`,
    name: name[identity.locale],
    url: `${url}#packages`,
    price: majorAmount(price.amountMinor),
    priceCurrency: price.currency,
    availability: IN_STOCK,
    seller: { "@id": ids(identity.origin).organization },
  }));
  return {
    "@type": "Service",
    "@id": `${url}#service`,
    name: service.name,
    serviceType: service.name,
    description: service.description,
    url,
    provider: { "@type": "ExerciseGym", "@id": ids(identity.origin).gym, name: identity.clubName },
    areaServed: { "@type": "City", name: city },
    ...(offers.length === 0 ? {} : { offers }),
  };
}

interface ListedItem {
  readonly name: string;
  /** مسار الصفحة التفصيلية بلا لغة */
  readonly path: string;
}

function itemList(identity: SiteIdentity, page: PageInput, items: readonly ListedItem[]) {
  return {
    "@type": "ItemList",
    "@id": `${absolute(identity, page.path)}#list`,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absolute(identity, item.path),
    })),
  } satisfies JsonObject;
}

/** عرض واجهة سارٍ بسعر معروض لباقة (القرار 117): سعره من عرض سعر السلة ونهايته الحقيقية. */
export interface ShowcaseOfferData {
  readonly id: string;
  readonly name: string;
  readonly planSlug: string;
  readonly planName: string;
  readonly total: Money;
  /** آخر يوم يسري فيه السعر (‎YYYY-MM-DD‎ على تقويم النادي)، أو null لعرض بلا نهاية. */
  readonly validUntil: string | null;
}

/**
 * عرض الواجهة Offer للباقة بالسعر المعروض في بطاقته، و`priceValidUntil` نهايته الحقيقية (اللحظة نفسها
 * التي يتوقف فيها الخصم). بلا نهاية لا تاريخ.
 */
function showcaseOfferNode(identity: SiteIdentity, page: PageInput, offer: ShowcaseOfferData) {
  const url = absolute(identity, page.path);
  return {
    "@type": "Offer",
    "@id": `${url}#offer-${offer.id}`,
    name: offer.name,
    url: `${url}#offers`,
    price: majorAmount(offer.total.amountMinor),
    priceCurrency: offer.total.currency,
    availability: IN_STOCK,
    ...(offer.validUntil === null ? {} : { priceValidUntil: offer.validUntil }),
    itemOffered: {
      "@type": "Product",
      name: offer.planName,
      url: absolute(identity, planPath(offer.planSlug)),
    },
    seller: { "@id": ids(identity.origin).organization },
  } satisfies JsonObject;
}

/** صفحة الاشتراكات: الباقات المعروضة للبيع بترتيب ظهورها، كل منها برابط صفحته، وعروض الواجهة بسعرها. */
export function membershipsGraph(
  identity: SiteIdentity,
  page: PageInput,
  plans: readonly MembershipPlan[],
  offers: readonly ShowcaseOfferData[] = [],
  passes: readonly MembershipPass[] = [],
): JsonObject {
  const items = plans.map((plan) => ({
    name: plan.name[identity.locale],
    path: planPath(plan.slug),
  }));
  return graphOf(
    identity,
    page,
    "CollectionPage",
    { mainEntity: itemList(identity, page, items) },
    [
      ...offers.map((offer) => showcaseOfferNode(identity, page, offer)),
      ...passes.map((pass) => passOfferNode(identity, page, pass)),
    ],
  );
}

/**
 * تذكرة يوم أو أسبوع (القرار 174): عرض بسعرها المحصَّل الآن ومدتها ISO 8601 (`P1D`، `P7D`)، في قسم
 * التذاكر من صفحة الاشتراكات نفسها (لا صفحة مستقلة لها).
 */
function passOfferNode(identity: SiteIdentity, page: PageInput, pass: MembershipPass): JsonObject {
  const url = absolute(identity, page.path);
  const until = validUntil(pass.discount?.endsAt ?? null, CLUB_TIME_ZONE);
  return {
    "@type": "Offer",
    "@id": `${url}#pass-${pass.slug}`,
    name: pass.name[identity.locale],
    url: `${url}#passes`,
    price: majorAmount(pass.price.amountMinor),
    priceCurrency: pass.price.currency,
    ...(until === null ? {} : { priceValidUntil: until }),
    availability: IN_STOCK,
    eligibleDuration: {
      "@type": "QuantitativeValue",
      value: pass.paidDays,
      unitCode: "DAY",
    },
    seller: { "@id": ids(identity.origin).organization },
  } satisfies JsonObject;
}

/** فهرس المدونة: المقالات الظاهرة بهذه اللغة بترتيب الفهرس. */
export function blogIndexGraph(
  identity: SiteIdentity,
  page: PageInput,
  articles: readonly { readonly slug: string; readonly title: string }[],
): JsonObject {
  const items = articles.map((article) => ({
    name: article.title,
    path: articlePath(article.slug),
  }));
  return graphOf(identity, page, "CollectionPage", { mainEntity: itemList(identity, page, items) });
}

/**
 * العرض: السعر الإجمالي من القاعدة (هللات صحيحة ← «1499.00» بـ`majorAmount`، بلا قسمة عشرية) وعملته،
 * والبائع النادي. الباقة هنا معروضة للبيع الآن (الصفحة 404 لغيرها)، فالتوفر InStock.
 */
function offerNode(identity: SiteIdentity, plan: MembershipPlan, url: string): JsonObject {
  // السعر المحصَّل الآن (القرار 167)، و`priceValidUntil` آخر يوم يسري فيه حين لعرضه التلقائي نهاية
  const until = validUntil(plan.discount?.endsAt ?? null, CLUB_TIME_ZONE);
  return {
    "@type": "Offer",
    "@id": `${url}#offer`,
    url,
    price: majorAmount(plan.price.amountMinor),
    priceCurrency: plan.price.currency,
    ...(until === null ? {} : { priceValidUntil: until }),
    availability: IN_STOCK,
    seller: { "@id": ids(identity.origin).organization },
  };
}

export interface PlanGraphInput {
  readonly page: PageInput;
  readonly plan: MembershipPlan;
  /** رابط مطلق لصورة الصفحة (صورة رأسها) */
  readonly imageUrl: string;
}

/** صفحة باقة: WebPage كيانها الرئيسي المنتج بعرضه الواحد، ومسار التنقل عبر الاشتراكات. */
export function planGraph(identity: SiteIdentity, input: PlanGraphInput): JsonObject {
  const { page, plan } = input;
  const url = absolute(identity, page.path);
  return graphOf(identity, page, "WebPage", {
    mainEntity: {
      "@type": "Product",
      "@id": `${url}#product`,
      name: plan.name[identity.locale],
      description: plan.summary[identity.locale],
      image: input.imageUrl,
      brand: { "@type": "Brand", name: identity.clubName },
      offers: offerNode(identity, plan, url),
    },
  });
}

/** صفحة شخص (القرار 123): ProfilePage كيانها الرئيسي Person بمعرّفه الذي تشير إليه المقالات. */
export function personGraph(identity: SiteIdentity, page: PageInput, person: BlogPerson) {
  return graphOf(identity, page, "ProfilePage", { mainEntity: personNode(identity, person) });
}
