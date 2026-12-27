import Link from "next/link";
import { buttonClass, ButtonLink } from "@/components/ui/button-link";
import { SERVICES_ANCHOR, type BookingQuery } from "@/config/service-booking";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { defaultDictionary, type Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import type { MyServices } from "@/server/services/my-services";
import { toServicesView, type BookedView, type ServiceView } from "./booking-view";
import { FocusOnMount } from "./focus-on-mount";
import { ConfirmBooking, SlotPicker } from "./slot-picker";
import styles from "./booking.module.css";

type BookingText = Dictionary["serviceSales"]["booking"];

interface ServiceSessionsProps {
  readonly data: MyServices;
  readonly locale: Locale;
  /** رمز صفحة الطلب، أو null من «حسابي» بجلسة موثقة. */
  readonly token: string | null;
  readonly path: string;
  readonly query: BookingQuery;
  readonly contact: ClubContact;
}

function BookingList({ items }: { readonly items: readonly BookedView[] }) {
  return (
    <ul className={styles.bookings}>
      {items.map((item) => (
        <li key={item.key}>
          <strong>{item.when}</strong>
          <span>{item.coach}</span>
          {item.status === null ? null : <small>{item.status}</small>}
        </li>
      ))}
    </ul>
  );
}

function Facts({ service, text }: { readonly service: ServiceView; readonly text: BookingText }) {
  return (
    <dl className={styles.facts}>
      <div>
        <dt>{service.allowance.label}</dt>
        <dd data-testid="service-allowance">{service.allowance.value}</dd>
      </div>
      {service.bought === null ? null : (
        <div>
          <dt>{text.bought}</dt>
          <dd data-testid="service-bought">{service.bought}</dd>
        </div>
      )}
      {service.until === null ? null : (
        <div>
          <dt>{text.until}</dt>
          <dd>{service.until}</dd>
        </div>
      )}
    </dl>
  );
}

interface CardProps extends Pick<ServiceSessionsProps, "locale" | "token" | "contact"> {
  readonly service: ServiceView;
  readonly text: BookingText;
}

/** ما يُفعل الآن: تأكيد موعد، أو اختيار موعد، أو فتح مواعيد هذه الخدمة، أو واتساب حين لا حجز. */
function Booking({ service, text, locale, token, contact }: CardProps) {
  if (service.confirm !== null) {
    const { confirm, id } = service;
    return (
      <ConfirmBooking confirm={confirm} text={text} serviceId={id} token={token} locale={locale} />
    );
  }
  if (service.picker !== null) {
    return <SlotPicker picker={service.picker} text={text} />;
  }
  if (service.openHref !== null) {
    return (
      <Link href={service.openHref} prefetch={false} className={buttonClass("primary", true)}>
        {text.choose}
        <span className="sr-only"> {service.name}</span>
      </Link>
    );
  }
  const message = fill(text.whatsappMessage, { reference: service.reference });
  return (
    <ButtonLink href={whatsappUrl(contact, message)} external variant="outline" block>
      {text.whatsapp}
    </ButtonLink>
  );
}

function ServiceCard(props: CardProps) {
  const { service, text } = props;
  const titleId = `service-${service.id}`;
  return (
    <article className={styles.service} aria-labelledby={titleId} data-service={service.id}>
      <h3 id={titleId}>{service.name}</h3>
      <Facts service={service} text={text} />
      {service.state === null ? null : (
        <p role="note" className={styles.state} data-testid="service-state">
          {service.state}
        </p>
      )}
      <div>
        <h4>{text.upcoming}</h4>
        {service.upcoming.length === 0 ? (
          <p className={styles.muted}>{text.noUpcoming}</p>
        ) : (
          <BookingList items={service.upcoming} />
        )}
      </div>
      <Booking {...props} />
      {service.past.length === 0 ? null : (
        <details className={styles.past}>
          <summary>{text.past}</summary>
          <BookingList items={service.past} />
        </details>
      )}
    </article>
  );
}

/**
 * جلسات العميل ومواعيده (القرار 181): الرصيد والصلاحية والحجوزات، ثم اختيار موعد وتأكيده. القسم نفسه في
 * صفحة الطلب وفي «حسابي»، ويعمل بلا JavaScript.
 */
export function ServiceSessions(props: ServiceSessionsProps) {
  const { data, locale, token, path, query, contact } = props;
  const text = defaultDictionary(locale).serviceSales.booking;
  const view = toServicesView(data, { locale, path, query, now: new Date() });
  const { result } = view;
  return (
    <section
      id={SERVICES_ANCHOR}
      aria-labelledby="services-title"
      className={styles.services}
      data-testid="my-services"
    >
      <h2 id="services-title">{token === null ? text.accountTitle : view.title}</h2>
      {result === null ? null : (
        <FocusOnMount
          key={`${query.booked ?? ""}:${query.problem ?? ""}:${query.slot ?? ""}`}
          role={result.kind === "done" ? "status" : "alert"}
          className={result.kind === "done" ? styles.done : styles.problem}
          testId="booking-result"
        >
          {result.text}
        </FocusOnMount>
      )}
      {view.services.map((service) => (
        <ServiceCard
          key={service.id}
          service={service}
          text={text}
          locale={locale}
          token={token}
          contact={contact}
        />
      ))}
    </section>
  );
}
