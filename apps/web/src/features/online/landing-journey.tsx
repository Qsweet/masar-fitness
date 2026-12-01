import { online as t } from "@/i18n/dictionaries/online-ar";
import { landing as copy } from "@/i18n/dictionaries/online-landing-ar";
import type { Program } from "./model";

export interface LandingOfferProps {
  name: string;
  priceLabel: string;
  perDayLabel: string | null;
  accessDays: number;
  offerHref: string;
  sessions: readonly Pick<Program["sessions"][number], "key" | "title" | "minutes">[];
  preview: boolean;
}

export function Journey() {
  return (
    <section id="journey" className="bs-journey" aria-labelledby="bs-journey-title">
      <div className="bs-journey-heading">
        <span className="bs-label">{copy.journey}</span>
        <h2 id="bs-journey-title">{copy.journeyTitle}</h2>
        <p>{copy.journeyIntro}</p>
      </div>
      <ol className="bs-journey-path">
        {copy.journeySteps.map(({ stage, title, detail }) => (
          <li key={stage}>
            <span>{stage}</span>
            <h3>{title}</h3>
            <p>{detail}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Sessions({ sessions }: Pick<LandingOfferProps, "sessions">) {
  return (
    <details className="bs-sessions">
      <summary>{copy.seeSessions}</summary>
      <ul>
        {sessions.map(({ key, title, minutes }) => (
          <li key={key}>
            <span>{title}</span>
            <span>
              {minutes} {t.minute}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PriceSummary({
  priceLabel,
  perDayLabel,
  accessDays,
  offerHref,
  preview,
}: Omit<LandingOfferProps, "name" | "sessions">) {
  return (
    <div className="bs-total">
      <dl>
        <div>
          <dt>{copy.total}</dt>
          <dd>
            <strong>{priceLabel}</strong>
          </dd>
        </div>
        <div className="bs-total-detail">
          <dt>{copy.access}</dt>
          <dd>
            {accessDays} {t.days}
          </dd>
        </div>
      </dl>
      <p className="bs-payment-note">
        {copy.onePayment} · {t.priceTax}
      </p>
      {perDayLabel !== null && (
        <p className="bs-daily-rate">
          {copy.perDayPrefix} <b>{perDayLabel}</b> {copy.perDaySuffix}
        </p>
      )}
      <a className="bs-button bs-button-dark" href={offerHref}>
        {preview ? copy.previewSubscribe : copy.subscribe}
      </a>
      {preview && <p className="bs-preview-price">{copy.previewPrice}</p>}
    </div>
  );
}

export function Subscribe({ name, sessions, ...terms }: LandingOfferProps) {
  return (
    <section id="subscribe" className="bs-subscribe" aria-labelledby="bs-subscribe-title">
      <div>
        <span className="bs-label">{copy.pricingKind}</span>
        <h2 id="bs-subscribe-title">{copy.valueTitle}</h2>
        <ul className="bs-inclusions" aria-label={name}>
          {copy.inclusions.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
        <Sessions sessions={sessions} />
      </div>
      <PriceSummary {...terms} />
    </section>
  );
}
