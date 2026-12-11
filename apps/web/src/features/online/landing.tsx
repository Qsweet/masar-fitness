"use client";

import type {
  AgeBracket,
  DailyActivity,
  FemaleStage,
  OnlineGender,
  OnlineGoalId,
} from "@masar/domain";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { landing as copy } from "@/i18n/dictionaries/online-landing-ar";
import { YallaStartLab } from "./yalla-start-lab";
import { DEFAULT_DAYS, getGenderSpec, getGoalsForGender } from "./yalla-start-lab-sim";
import { LandingHero } from "./landing-hero";
import { Journey, Subscribe, type LandingOfferProps } from "./landing-journey";
import { LandingProof } from "./landing-proof";
import { LandingVisionShowcase } from "./landing-vision-showcase";
import type { Program } from "./model";

export interface ProgramLandingProps extends LandingOfferProps {
  firstSession: Program["sessions"][number];
  heroImage: ReactNode;
  initialGender?: OnlineGender;
}

const GENDER_COOKIE_MAX_AGE = 2592000;

function persistGenderCookie(gender: OnlineGender) {
  if (typeof document !== "undefined") {
    document.cookie = `masar_online_gender=${gender}; Path=/; Max-Age=${String(GENDER_COOKIE_MAX_AGE)}; SameSite=Lax`;
  }
}

function buildOfferHref(
  base: string,
  params: {
    readonly gender: OnlineGender;
    readonly goalId: OnlineGoalId;
    readonly weightKg: number;
    readonly days: number;
    readonly ageBracket: AgeBracket;
    readonly dailyActivity: DailyActivity;
    readonly femaleStage: FemaleStage;
  },
): string {
  const qs = new URLSearchParams({
    gender: params.gender,
    goal: params.goalId,
    weight: String(params.weightKg),
    days: String(params.days),
    age: params.ageBracket,
    activity: params.dailyActivity,
  });
  if (params.gender === "female") qs.set("stage", params.femaleStage);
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

function MobileStickyCta({
  goalLabel,
  weightKg,
  priceLabel,
  href,
  isF,
}: {
  readonly goalLabel: string;
  readonly weightKg: number;
  readonly priceLabel: string;
  readonly href: string;
  readonly isF: boolean;
}) {
  return (
    <div className="bs-mobile-cta" role="region" aria-label="اشتراك سريع في يلا ستارت">
      <div className="bs-mobile-cta-meta">
        <strong>خطة {goalLabel} ({weightKg} كجم)</strong>
        <span>{priceLabel} · مدى / Apple Pay</span>
      </div>
      <Link className="mo-primary" href={href}>
        {isF ? "ابدئي الآن" : "ابدأ الآن"}
      </Link>
    </div>
  );
}

export function ProgramLanding(props: ProgramLandingProps) {
  const startGender: OnlineGender = props.initialGender ?? "male";
  const [gender, setGender] = useState<OnlineGender>(startGender);
  const [goalId, setGoalId] = useState<OnlineGoalId>("fat_loss");
  const [weightKg, setWeightKg] = useState<number>(getGenderSpec(startGender).defaultWeightKg);
  const [days, setDays] = useState<number>(DEFAULT_DAYS);
  const [ageBracket, setAgeBracket] = useState<AgeBracket>("18_30");
  const [dailyActivity, setDailyActivity] = useState<DailyActivity>("moderate");
  const [femaleStage, setFemaleStage] = useState<FemaleStage>("standard");

  const handleGender = (next: OnlineGender) => {
    setGender(next);
    setWeightKg(getGenderSpec(next).defaultWeightKg);
    if (next === "male") setFemaleStage("standard");
    persistGenderCookie(next);
  };
  const personalizedHref = buildOfferHref(props.offerHref, {
    gender, goalId, weightKg, days, ageBracket, dailyActivity, femaleStage,
  });
  const activeGoalLabel = getGoalsForGender(gender)[goalId].label;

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
      <YallaStartLab
        gender={gender} goalId={goalId} weightKg={weightKg} days={days}
        ageBracket={ageBracket} dailyActivity={dailyActivity} femaleStage={femaleStage}
        onGender={handleGender} onGoal={setGoalId} onWeight={setWeightKg} onDays={setDays}
        onAge={setAgeBracket} onActivity={setDailyActivity} onFemaleStage={setFemaleStage}
        offerHref={personalizedHref}
      />
      <LandingVisionShowcase gender={gender} offerHref={personalizedHref} />
      <Studio session={props.firstSession} />
      <Journey />
      <LandingProof gender={gender} priceLabel={props.priceLabel} offerHref={personalizedHref} />
      <Subscribe {...props} offerHref={personalizedHref} />
      <Questions />
      <MobileStickyCta
        goalLabel={activeGoalLabel} weightKg={weightKg} priceLabel={props.priceLabel}
        href={personalizedHref} isF={gender === "female"}
      />
    </div>
  );
}
