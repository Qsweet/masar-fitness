import { majorNumber, type Quote, type ServiceOfferTerms } from "@masar/domain";
import { PageEvent } from "@/components/tracking/page-event";
import { planPayload } from "@/components/tracking/plan-payload";
import type { TrackPayload } from "@/components/tracking/types";
import type { Locale } from "@/i18n/locales";
import { getMembershipPass, getMembershipPlan } from "@/server/catalog";

type Payload = Omit<TrackPayload, "eventId">;

/** بدء الشراء بإجمالي العرض المحسوب على الخادم وسطوره. */
function quotePayload(quote: Quote, locale: Locale): Payload {
  return {
    value: majorNumber(quote.total.amountMinor),
    valueMinor: quote.total.amountMinor,
    currency: quote.total.currency,
    lines: quote.lines.map((line) => ({
      id: line.slug,
      name: line.name[locale],
      price: majorNumber(line.total.amountMinor),
      priceMinor: line.total.amountMinor,
    })),
  };
}

export interface FunnelEventsProps {
  readonly locale: Locale;
  readonly slug: string;
  readonly addedId: string | undefined;
  readonly quote: Quote;
  readonly service: ServiceOfferTerms | null;
}

/** ما أُضيف: باقة أشهر أو تذكرة بسعرها من القاعدة، أو الخدمة بسعر عرضها (سطر واحد بلا إضافات). */
async function addedPayload(props: FunnelEventsProps): Promise<Payload | undefined> {
  const { slug, locale, quote, service } = props;
  if (service !== null) {
    return quotePayload(quote, locale);
  }
  const plan = (await getMembershipPlan(slug)) ?? (await getMembershipPass(slug));
  return plan === undefined ? undefined : planPayload(plan, locale);
}

/**
 * حدثا القمع في الصفحة الواحدة (القرار 176) بالاسمين نفسيهما: الإضافة لمن وصل بضغطة «اختر» وحده، بسعر
 * الباقة من القاعدة، ثم بدء الشراء بإجمالي العرض. رقم الضغطة مفتاح «مرة واحدة»: تحديث الصفحة أو
 * الملخص لا يكرر أيًّا منهما، وضغطة جديدة حدثان جديدان. من وصل برابط: بدء الشراء عند كل فتح كما كان.
 * الخدمة الخاصة (التأهيل) بلا أي حدث: اسمها وحده يدل على حالة صحية (القرار 181).
 */
export async function FunnelEvents(props: FunnelEventsProps) {
  const { locale, quote, addedId, service } = props;
  if (service?.private === true) {
    return null;
  }
  const added = addedId === undefined ? undefined : await addedPayload(props);
  return (
    <>
      {added === undefined || addedId === undefined ? null : (
        <PageEvent event="add_to_cart" payload={added} onceKey={`add_to_cart:${addedId}`} />
      )}
      <PageEvent
        event="begin_checkout"
        payload={quotePayload(quote, locale)}
        {...(addedId === undefined ? {} : { onceKey: `begin_checkout:${addedId}` })}
      />
    </>
  );
}
