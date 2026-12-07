"use client";

import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import type { ReactNode } from "react";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { landing as copy } from "@/i18n/dictionaries/online-landing-ar";
import type { Program } from "./model";

export interface HeroProps {
  readonly firstSession: Program["sessions"][number];
  readonly priceLabel: string;
  readonly accessDays: number;
  readonly offerHref: string;
  readonly heroImage: ReactNode;
  readonly gender: OnlineGender;
  readonly onGender: (g: OnlineGender) => void;
}

function HeroFacts({
  firstTitle,
  minutes,
  priceLabel,
  accessDays,
}: {
  readonly firstTitle: string;
  readonly minutes: number;
  readonly priceLabel: string;
  readonly accessDays: number;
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

function GenderToggle({
  isF,
  onGender,
}: {
  readonly isF: boolean;
  readonly onGender: (g: OnlineGender) => void;
}) {
  return (
    <div className="bs-hero-top">
      <p className="bs-audience">
        {isF ? "يلا ستارت · مخصّص للنساء" : "يلا ستارت · مخصّص للرجال"}
      </p>
      <div className="bs-gender-toggle" role="group" aria-label="اختر البرنامج للرجال أو للنساء">
        <button
          type="button"
          aria-pressed={!isF}
          className={!isF ? "bs-gender-active" : undefined}
          onClick={() => { onGender("male"); }}
        >
          للرجال
        </button>
        <button
          type="button"
          aria-pressed={isF}
          className={isF ? "bs-gender-active" : undefined}
          onClick={() => { onGender("female"); }}
        >
          للنساء
        </button>
      </div>
    </div>
  );
}

export function LandingHero({
  firstSession,
  priceLabel,
  accessDays,
  offerHref,
  heroImage,
  gender,
  onGender,
}: HeroProps) {
  const isF = gender === "female";
  return (
    <section className="bs-hero" aria-labelledby="bs-title">
      <figure className="bs-hero-photo">{heroImage}</figure>
      <div className="bs-hero-copy">
        <GenderToggle isF={isF} onGender={onGender} />
        <h1 id="bs-title">
          {isF ? "غيّري جسمكِ في 20 دقيقة يوميًا" : copy.titleLead}
          <br />
          <em>{isF ? "بمدربكِ وتوأمكِ الرقمي." : copy.titleAccent}</em>
        </h1>
        <p className="bs-description">
          {isF
            ? "مخصّص لعمركِ، وزنكِ، نمط يومكِ، وحالتكِ (يشمل وضع الحمل الآمن وتعافي ما بعد الولادة والرضاعة). وجبات من مطبخكِ السعودي وتمارين منزلية لطيفة تبدأ خلال 60 ثانية."
            : "مخصّص لعمرك، وزنك، ونمط يومك (مكتبي أو نشط) — بدون أجهزة. توأمك الرقمي يبني تمرينك اليومي، يضبط وجباتك من مطبخك السعودي مع قائمة مقاضي جاهزة، ويتابع تعافيك خطوة بخطوة."}
        </p>
        <div className="bs-actions">
          <Link className="bs-button bs-button-dark" href={offerHref}>
            {isF ? "ابدئي تحولكِ الآن" : copy.tryDay} ←
          </Link>
          <a className="bs-button bs-button-glass" href="#yalla-start-lab">
            {isF ? "جرّبي المختبر التفاعلي مجانًا" : copy.seeValue}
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
