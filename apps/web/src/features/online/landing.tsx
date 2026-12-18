"use client";

import type { OnlineGender } from "@masar/domain";
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { landing as copy } from "@/i18n/dictionaries/online-landing-ar";
import { cx } from "@/lib/cx";
import type { LandingOfferProps } from "./landing-journey";
import {
  BottomDarkCtaBanner,
  PricingTiersSection,
  Vision2030TrustStrip,
  type LandingTierOffer,
} from "./landing-v6-pricing";
import {
  GoalsSelectorSection,
  HowItWorksDarkBanner,
  SuggestedWorkoutsSection,
  WhyYallaStartSection,
  type LandingGoalId,
} from "./landing-v6-sections";
import styles from "./landing-v6.module.css";
import type { Program } from "./model";

export interface ProgramLandingProps extends LandingOfferProps {
  firstSession: Program["sessions"][number];
  heroImage: ReactNode;
  initialGender?: OnlineGender;
  catalogTiers?: readonly LandingTierOffer[];
}

const GENDER_COOKIE_MAX_AGE = 2592000;
const MAX_PUBLIC_FAQS = 4;

function persistGenderCookie(gender: OnlineGender) {
  if (typeof document !== "undefined") {
    document.cookie = `masar_online_gender=${gender}; Path=/; Max-Age=${String(GENDER_COOKIE_MAX_AGE)}; SameSite=Lax`;
  }
}

function buildOfferHref(base: string, gender: OnlineGender, goal: LandingGoalId): string {
  const [path = base, existingQuery = ""] = base.split("?");
  const qs = new URLSearchParams(existingQuery);
  qs.set("gender", gender);
  qs.set("goal", goal);
  return `${path}?${qs.toString()}`;
}

export const landingPhoto = {
  src: "/online/yalla-start-lime-holo-hero.jpg",
  alt: "تحليل القوام والتمارين بالذكاء الاصطناعي في يلا ستارت",
  width: 1280,
  height: 720,
  loading: "eager",
  fetchPriority: "high",
} as const;

function HeroVisualPanel({ isF }: { readonly isF: boolean }) {
  return (
    <div className={styles.heroVisual}>
      <Image
        src={isF ? "/online/twin-female-front.jpg" : "/online/yalla-start-lime-holo-hero.jpg"}
        alt="متدرب يستخدم محلل القوام ثلاثي الأبعاد بالذكاء الاصطناعي في يلا ستارت"
        width={1280}
        height={720}
        priority
        className={styles.heroImg}
      />
      <aside className={styles.heroGlassBadge} aria-label="معاينة تحليل الجسم الذكي">
        <div className={styles.glassHead}>
          <span>تحليل الجسم AI</span>
          <span>33 نقطة</span>
        </div>
        <div className={styles.glassScore}>
          <strong dir="ltr">92%</strong>
          <span>جاهزية التمرين</span>
        </div>
        <ul className={styles.glassChecks}>
          <li><span>قوة الساقين</span><b>✓</b></li>
          <li><span>توازن الجسم</span><b>✓</b></li>
          <li><span>نطاق الحركة</span><b>✓</b></li>
        </ul>
      </aside>
    </div>
  );
}

function HeroSection({
  gender,
  onGender,
  offerHref,
}: {
  readonly gender: OnlineGender;
  readonly onGender: (next: OnlineGender) => void;
  readonly offerHref: string;
}) {
  const isF = gender === "female";
  return (
    <section id="top" className={styles.heroCard} aria-labelledby="hero-v6-title">
      <div className={styles.heroCopy}>
        <div className={styles.heroTopRow}>
          <span className={styles.heroKicker}>يلا ستارت · بإشراف مدربين معتمدين</span>
          <div className={styles.genderSwitch} role="group" aria-label="اختر الهوية">
            <button
              type="button"
              className={cx(styles.genderBtn, !isF && styles.genderBtnActive)}
              aria-pressed={!isF}
              onClick={() => {
                onGender("male");
              }}
            >
              للرجال
            </button>
            <button
              type="button"
              className={cx(styles.genderBtn, isF && styles.genderBtnActive)}
              aria-pressed={isF}
              onClick={() => {
                onGender("female");
              }}
            >
              للنساء
            </button>
          </div>
        </div>
        <h1 id="hero-v6-title" className={styles.heroTitle}>
          <span className={styles.heroUnderline}>جسمك. هدفك. خطتك.</span>
        </h1>
        <p className={styles.heroSub}>
          تمارين، تغذية من مطبخك السعودي، متابعة مدربين معتمدين، وذكاء اصطناعي يحلّل حركتك بـ 33 نقطة في مكان واحد.
        </p>
        <div className={styles.heroActions}>
          <Link href={offerHref} className={styles.limeBtn}>
            {isF ? "ابدئي الآن ←" : "ابدأ الآن ←"}
          </Link>
          <a href="#goals" className={styles.outlineBtn}>
            اعرف خطتك
          </a>
        </div>
        <p className={styles.heroTrust}>{copy.trustStrip}</p>
      </div>
      <HeroVisualPanel isF={isF} />
    </section>
  );
}

function Questions() {
  const items = copy.qa.slice(0, MAX_PUBLIC_FAQS);
  return (
    <section aria-labelledby="bs-faq-title">
      <div className={styles.sectionHead}>
        <h2 id="bs-faq-title" className={styles.sectionTitle}>{copy.questions}</h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
      </div>
      <div className={styles.faqList} style={{ marginTop: "1.25rem" }}>
        {items.map(([question, answer]) => (
          <details key={question} className={styles.faqItem}>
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
  const [goal, setGoal] = useState<LandingGoalId>("muscle");

  const handleGender = (next: OnlineGender) => {
    setGender(next);
    persistGenderCookie(next);
  };
  const personalizedHref = buildOfferHref(props.offerHref, gender, goal);
  const isF = gender === "female";

  return (
    <div className={styles.page} data-gender={gender}>
      <HeroSection gender={gender} onGender={handleGender} offerHref={personalizedHref} />
      <GoalsSelectorSection selectedGoal={goal} onSelectGoal={setGoal} />
      <WhyYallaStartSection />
      <HowItWorksDarkBanner />
      <SuggestedWorkoutsSection offerHref={personalizedHref} />
      <PricingTiersSection
        priceLabel={props.priceLabel}
        perDayLabel={props.perDayLabel}
        accessDays={props.accessDays}
        offerHref={personalizedHref}
        catalogTiers={props.catalogTiers}
        querySuffix={`?gender=${gender}&goal=${goal}`}
        preview={props.preview}
        isF={isF}
      />
      <Vision2030TrustStrip />
      <Questions />
      <BottomDarkCtaBanner offerHref={personalizedHref} isF={isF} />
      <MobileStickyCta priceLabel={props.priceLabel} href={personalizedHref} isF={isF} />
    </div>
  );
}
