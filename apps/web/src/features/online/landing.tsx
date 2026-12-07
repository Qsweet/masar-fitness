import Link from "next/link";
import type { ReactNode } from "react";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { landing as copy } from "@/i18n/dictionaries/online-landing-ar";
import { YallaStartLab } from "./yalla-start-lab";
import { Journey, Subscribe, type LandingOfferProps } from "./landing-journey";
import type { Program } from "./model";

export interface ProgramLandingProps extends LandingOfferProps {
  firstSession: Program["sessions"][number];
  heroImage: ReactNode;
}

export const landingPhoto = {
  src: "/online/yalla-start-hero-pro.jpg",
  alt: "",
  width: 1200,
  height: 896,
  loading: "eager",
  fetchPriority: "high",
} as const;

const slots = [
  { id: "morning", label: copy.morning, time: "07:00", shown: "٧:٠٠ ص", note: copy.morningNote },
  {
    id: "afternoon",
    label: copy.afternoon,
    time: "16:30",
    shown: "٤:٣٠ م",
    note: copy.afternoonNote,
  },
  { id: "evening", label: copy.evening, time: "20:00", shown: "٨:٠٠ م", note: copy.eveningNote },
] as const;

function Hero({
  firstSession,
  priceLabel,
  accessDays,
  offerHref,
  heroImage,
}: Pick<
  ProgramLandingProps,
  "firstSession" | "priceLabel" | "accessDays" | "offerHref" | "heroImage"
>) {
  return (
    <section className="bs-hero" aria-labelledby="bs-title">
      <HeroPhoto image={heroImage} />
      <div className="bs-hero-copy">
        <p className="bs-audience">{copy.programType}</p>
        <h1 id="bs-title">
          {copy.titleLead}
          <br />
          <em>{copy.titleAccent}</em>
        </h1>
        <p className="bs-description">{copy.description}</p>
        <div className="bs-actions">
          <Link className="bs-button bs-button-dark" href={offerHref}>
            {copy.tryDay} ←
          </Link>
          <a className="bs-button bs-button-glass" href="#yalla-start-lab">
            {copy.seeValue}
          </a>
        </div>
        <p className="bs-trust-strip">{copy.trustStrip}</p>
        <HeroFacts
          firstTitle={firstSession.title}
          minutes={firstSession.minutes}
          priceLabel={priceLabel}
          accessDays={accessDays}
        />
      </div>
    </section>
  );
}

function HeroFacts({
  firstTitle,
  minutes,
  priceLabel,
  accessDays,
}: Pick<ProgramLandingProps, "priceLabel" | "accessDays"> & {
  firstTitle: string;
  minutes: number;
}) {
  return (
    <dl className="bs-hero-facts">
      <div>
        <dt>{copy.firstSession}</dt>
        <dd>{firstTitle}</dd>
      </div>
      <div>
        <dt>{copy.duration}</dt>
        <dd>
          {minutes} {t.minute}
        </dd>
      </div>
      <div>
        <dt>{copy.home}</dt>
        <dd>{copy.equipment}</dd>
      </div>
      <div>
        <dt>{copy.total}</dt>
        <dd className="bs-hero-price">
          <span>{priceLabel}</span>
          <small>
            {accessDays} {t.days}
          </small>
        </dd>
      </div>
    </dl>
  );
}

function HeroPhoto({ image }: { image: ReactNode }) {
  return <figure className="bs-hero-photo">{image}</figure>;
}

function StudioSlots() {
  return (
    <fieldset className="bs-slots">
      <legend>{copy.slotLabel}</legend>
      {slots.map((slot, index) => (
        <label key={slot.id} className="bs-slot">
          <input type="radio" name="bs-preview-time" value={slot.id} defaultChecked={index === 0} />
          <span>{slot.label}</span>
          <time dateTime={slot.time}>{slot.shown}</time>
        </label>
      ))}
    </fieldset>
  );
}

function Studio({ session }: { session: ProgramLandingProps["firstSession"] }) {
  return (
    <section id="studio" className="bs-studio" aria-labelledby="bs-studio-title">
      <div className="bs-studio-outline">
        <span className="bs-label">{copy.studio}</span>
        <h2 id="bs-studio-title">{copy.studioTitle}</h2>
        <p>{copy.studioDescription}</p>
        <StudioSlots />
      </div>
      <div className="bs-day">
        <div className="bs-day-head">
          <span>{copy.previewLabel}</span>
          {slots.map((slot) => (
            <span className="bs-slot-specific" data-slot={slot.id} key={slot.id}>
              {slot.note}
            </span>
          ))}
        </div>
        <ol className="bs-agenda">
          <li>
            <span className="bs-agenda-dot" aria-hidden="true" />
            <span>{copy.before}</span>
          </li>
          <li className="bs-agenda-session">
            <span className="bs-agenda-dot" aria-hidden="true" />
            <div>
              <strong>{session.title}</strong>
              <small>
                {session.minutes} {t.minute}
              </small>
            </div>
            {slots.map((slot) => (
              <time
                className="bs-slot-specific"
                data-slot={slot.id}
                dateTime={slot.time}
                key={slot.id}
              >
                {slot.shown}
              </time>
            ))}
          </li>
          <li>
            <span className="bs-agenda-dot" aria-hidden="true" />
            <span>{copy.after}</span>
          </li>
        </ol>
        <SessionSteps blocks={session.blocks} />
      </div>
    </section>
  );
}

function SessionSteps({ blocks }: { blocks: ProgramLandingProps["firstSession"]["blocks"] }) {
  return (
    <details className="bs-steps" id="session-steps">
      <summary>{copy.steps}</summary>
      <ol>
        {blocks.map((block, index) => (
          <li key={`${String(index)}-${block.title}`}>
            <b>{block.title}</b>
            <p>{block.detail}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

function Questions() {
  return (
    <section className="bs-faq" aria-labelledby="bs-faq-title">
      <h2 id="bs-faq-title">{copy.questions}</h2>
      <div>
        {copy.qa.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function ProgramLanding(props: ProgramLandingProps) {
  return (
    <div className="bs">
      <Hero
        firstSession={props.firstSession}
        priceLabel={props.priceLabel}
        accessDays={props.accessDays}
        offerHref={props.offerHref}
        heroImage={props.heroImage}
      />
      <YallaStartLab offerHref={props.offerHref} />
      <Studio session={props.firstSession} />
      <Journey />
      <Subscribe {...props} />
      <Questions />
      <div className="bs-mobile-cta" role="region" aria-label="اشتراك سريع في يلا ستارت">
        <div className="bs-mobile-cta-meta">
          <strong>يلا ستارت — Yalla Start</strong>
          <span>{props.priceLabel} · مدى / Apple Pay</span>
        </div>
        <Link className="mo-primary" href={props.offerHref}>
          اشترك الآن
        </Link>
      </div>
    </div>
  );
}
