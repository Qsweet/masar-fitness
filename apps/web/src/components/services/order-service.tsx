import type { OrderService, OrderView } from "@masar/db";
import { freeSessionsOf } from "@masar/domain";
import type { OrderServiceView } from "@/components/checkout/order-review";
import { bookingPath, type BookingQuery } from "@/config/service-booking";
import type { ClubContact } from "@/content/site/club-links";
import { defaultDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import type { MyServices } from "@/server/services/my-services";
import { packageText } from "./package-view";
import { ServiceRules } from "./service-rules";
import { ServiceSessions } from "./service-sessions";

interface OrderServiceSource {
  readonly order: OrderView;
  readonly service: OrderService | null;
  readonly sessions: MyServices | null;
  readonly locale: Locale;
  readonly token: string;
  readonly query: BookingQuery;
  readonly contact: ClubContact;
}

function contentOf(source: OrderServiceSource, service: OrderService) {
  const { order, sessions, locale, token, query, contact } = source;
  if (sessions !== null) {
    const path = bookingPath(token, locale);
    const access = { locale, token, path, query, contact };
    return <ServiceSessions data={sessions} {...access} />;
  }
  return order.effectiveStatus === "pending_payment" ? (
    <>
      {freeSessionsOf(service.package) === 0 ? null : (
        <p data-testid="service-bought">
          <strong>{defaultDictionary(locale).serviceSales.booking.bought}:</strong>{" "}
          {packageText(service, locale)}
        </p>
      )}
      <ServiceRules terms={service} locale={locale} />
    </>
  ) : null;
}

/** ما تزيده الخدمة على صفحة الطلب: قواعدها ما دام معلّقًا، وجلساتها ومواعيدها بعد الدفع. */
export function orderServiceView(source: OrderServiceSource): OrderServiceView | null {
  const { service, sessions, locale } = source;
  if (service === null) {
    return null;
  }
  const { paidLead, receiptNote } = defaultDictionary(locale).serviceSales.order;
  return {
    paidText: (sessions?.open ?? null) === null ? receiptNote : `${paidLead} ${receiptNote}`,
    content: contentOf(source, service),
  };
}
