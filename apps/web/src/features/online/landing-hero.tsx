"use client";

import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import type { ReactNode } from "react";
import type { online } from "@/i18n/dictionaries/online-ar";
import type { landing } from "@/i18n/dictionaries/online-landing-ar";
import type { Program } from "./model";

type HeroCopy = Pick<
  typeof landing,
  | "description"
  | "duration"
  | "equipment"
  | "firstSession"
  | "home"
  | "seeValue"
  | "titleAccent"
  | "titleLead"
  | "total"
  | "trustStrip"
  | "tryDay"
> &
  Pick<typeof online, "days" | "minute">;

export interface HeroProps {
  readonly copy: HeroCopy;
  readonly firstSession: Program["sessions"][number];
  readonly priceLabel: string;
  readonly accessDays: number;
  readonly offerHref: string;
  readonly heroImage: ReactNode;
  readonly gender: OnlineGender;
  readonly onGender: (g: OnlineGender) => void;
}

function HeroFacts({
  copy,
  firstTitle,
  minutes,
  priceLabel,
  accessDays,
}: {
  readonly copy: HeroCopy;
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
          {minutes} {copy.minute}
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
            {accessDays} {copy.days}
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
      <p className="bs-audience">{isF ? "يلا ستارت · مخصّص للنساء" : "يلا ستارت · مخصّص للرجال"}</p>
      <div className="bs-gender-toggle" role="group" aria-label="اختر البرنامج للرجال أو للنساء">
        <button
          type="button"
          aria-pressed={!isF}
          className={!isF ? "bs-gender-active" : undefined}
          onClick={() => {
            onGender("male");
          }}
        >
          للرجال
        </button>
        <button
          type="button"
          aria-pressed={isF}
          className={isF ? "bs-gender-active" : undefined}
          onClick={() => {
            onGender("female");
          }}
        >
          للنساء
        </button>
      </div>
    </div>
  );
}

export function LandingHero({
  copy,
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
          {isF ? "المرّة هذي… بتكملينها للنهاية." : copy.titleLead}
          <br />
          <em>
            {isF ? "قوام أشدّ وطاقة أعلى من بيتكِ… بخصوصية كاملة وإشراف مدربين." : copy.titleAccent}
          </em>
        </h1>
        <p className="bs-description">
          {isF
            ? "مصمّم لعمركِ، نمط يومكِ، ومرحلتكِ (يشمل وضع الحمل الآمن وتعافي ما بعد الولادة والرضاعة). تمارين منزلية لطيفة، وجبات من مطبخكِ بلا حرمان، وتحليل قوام محلي على جوالكِ دون رفع أي صورة."
            : copy.description}
        </p>
        <div className="bs-actions">
          <Link className="bs-button bs-button-dark" href={offerHref}>
            {isF ? "افتحي خطتكِ الآن" : copy.tryDay} ←
          </Link>
          <a className="bs-button bs-button-glass" href="#vision-coach">
            {isF ? "اكتشفي وش ينتظركِ بالداخل ↓" : copy.seeValue}
          </a>
        </div>
        <p className="bs-trust-strip">{copy.trustStrip}</p>
        <HeroFacts
          copy={copy}
          firstTitle={firstSession.title}
          minutes={firstSession.minutes}
          priceLabel={priceLabel}
          accessDays={accessDays}
        />
      </div>
    </section>
  );
}
