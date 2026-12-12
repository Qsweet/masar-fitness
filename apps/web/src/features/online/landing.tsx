"use client";

import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { landing as copy } from "@/i18n/dictionaries/online-landing-ar";
import { LandingHero } from "./landing-hero";
import { Subscribe, type LandingOfferProps } from "./landing-journey";
import { LandingProof } from "./landing-proof";
import { LandingVisionShowcase } from "./landing-vision-showcase";
import type { Program } from "./model";

export interface ProgramLandingProps extends LandingOfferProps {
  firstSession: Program["sessions"][number];
  heroImage: ReactNode;
  initialGender?: OnlineGender;
}

const GENDER_COOKIE_MAX_AGE = 2592000;
const MAX_PUBLIC_FAQS = 4;

function persistGenderCookie(gender: OnlineGender) {
  if (typeof document !== "undefined") {
    document.cookie = `masar_online_gender=${gender}; Path=/; Max-Age=${String(GENDER_COOKIE_MAX_AGE)}; SameSite=Lax`;
  }
}

function buildOfferHref(base: string, gender: OnlineGender): string {
  const qs = new URLSearchParams({ gender });
  return `${base}?${qs.toString()}`;
}

export const landingPhoto = {
  src: "/online/yalla-start-hero-pro.jpg",
  alt: "",
  width: 1200,
  height: 896,
  loading: "eager",
  fetchPriority: "high",
} as const;

function Questions() {
  const items = copy.qa.slice(0, MAX_PUBLIC_FAQS);
  return (
    <section className="bs-faq" aria-labelledby="bs-faq-title">
      <h2 id="bs-faq-title">{copy.questions}</h2>
      <div>
        {items.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function MobileStickyCta({
  priceLabel,
  href,
  isF,
}: {
  readonly priceLabel: string;
  readonly href: string;
  readonly isF: boolean;
}) {
  return (
    <div className="bs-mobile-cta" role="region" aria-label="اشتراك سريع في يلا ستارت">
      <div className="bs-mobile-cta-meta">
        <strong>{isF ? "يلا ستارت — للنساء" : "يلا ستارت — للرجال"}</strong>
        <span>{priceLabel} · مدى / Apple Pay</span>
      </div>
      <Link className="mo-primary" href={href}>
        {isF ? "ابدئي الآن" : "ابدأ الآن"}
      </Link>
    </div>
  );
}

export function ProgramLanding(props: ProgramLandingProps) {
  const [gender, setGender] = useState<OnlineGender>(props.initialGender ?? "male");

  const handleGender = (next: OnlineGender) => {
    setGender(next);
    persistGenderCookie(next);
  };
  const personalizedHref = buildOfferHref(props.offerHref, gender);

  return (
    <div className="bs" data-gender={gender}>
      <LandingHero
        firstSession={props.firstSession}
        priceLabel={props.priceLabel}
        accessDays={props.accessDays}
        offerHref={personalizedHref}
        heroImage={props.heroImage}
        gender={gender}
        onGender={handleGender}
      />
      <LandingVisionShowcase gender={gender} offerHref={personalizedHref} />
      <LandingProof gender={gender} priceLabel={props.priceLabel} offerHref={personalizedHref} />
      <Subscribe {...props} offerHref={personalizedHref} />
      <Questions />
      <MobileStickyCta
        priceLabel={props.priceLabel}
        href={personalizedHref}
        isF={gender === "female"}
      />
    </div>
  );
}
