"use client";

import type { OnlineGender } from "@masar/domain";
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { buildOfferHref } from "./landing-options";
import { daysText } from "@/i18n/dictionaries/online-days-ar";
import { landingPricing } from "@/i18n/dictionaries/online-landing-ar";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
import type { YallaCmsConfig } from "@/server/online/cms";
import type { LandingOfferProps } from "./landing-journey";
import {
  BottomDarkCtaBanner,
  PricingTiersSection,
  Vision2030TrustStrip,
} from "./landing-v6-pricing";
import type { LandingTierOffer, TierHighlight } from "./landing-tiers";
import {
  GoalsSelectorSection,
  HowItWorksDarkBanner,
  SuggestedWorkoutsSection,
  WhyYallaStartSection,
  type LandingGoalId,
} from "./landing-v6-sections";
import styles from "./landing-v6.module.css";

/** مكوّن عميل في صفحة عامة: كل ما يمر هنا يصل إلى الزائر، فلا جلسات ولا محتوى مدفوع. */
export interface ProgramLandingProps extends Omit<LandingOfferProps, "sessions"> {
  questionsTitle: string;
  initialGender?: OnlineGender;
  catalogTiers: readonly LandingTierOffer[];
  sharedContent: boolean;
  highlight: TierHighlight | null;
  cms: YallaCmsConfig;
  /** دعوة التجربة المجانية حين يفعّلها المالك (القرار 184). */
  trial?: ReactNode;
}

const GENDER_COOKIE_MAX_AGE = 2592000;
const MAX_PUBLIC_FAQS = 4;

function persistGenderCookie(gender: OnlineGender) {
  if (typeof document !== "undefined") {
    document.cookie = `masar_online_gender=${gender}; Path=/; Max-Age=${String(GENDER_COOKIE_MAX_AGE)}; SameSite=Lax`;
  }
}

function HeroVisualPanel({
  isF,
  hero,
}: {
  readonly isF: boolean;
  readonly hero: YallaCmsConfig["hero"];
}) {
  return (
    <div className={styles.heroVisual}>
      <Image
        src={isF ? hero.heroImageFemale : hero.heroImageMale}
        alt="متدرب يستخدم محلل القوام ثلاثي الأبعاد بالذكاء الاصطناعي في يلا ستارت"
        width={1280}
        height={720}
        priority
        sizes="(max-width: 960px) 100vw, 60vw"
        className={styles.heroImg}
      />
      <aside className={styles.heroGlassBadge} aria-label="معاينة تحليل الجسم الذكي">
        <div className={styles.glassHead}>
          <span>مثال لتحليل الحركة</span>
          <span>33 نقطة</span>
        </div>
        <div className={styles.glassScore}>
          <strong dir="ltr">{hero.readinessScore}</strong>
          <span>جاهزية التمرين</span>
        </div>
        <ul className={styles.glassChecks}>
          <li>
            <span>قوة الساقين</span>
            <b>✓</b>
          </li>
          <li>
            <span>توازن الجسم</span>
            <b>✓</b>
          </li>
          <li>
            <span>نطاق الحركة</span>
            <b>✓</b>
          </li>
        </ul>
      </aside>
    </div>
  );
}

function HeroSection({
  gender,
  onGender,
  offerHref,
  hero,
}: {
  readonly gender: OnlineGender;
  readonly onGender: (next: OnlineGender) => void;
  readonly offerHref: string;
  readonly hero: YallaCmsConfig["hero"];
}) {
  const isF = gender === "female";
  return (
    <section id="top" className={styles.heroCard} aria-labelledby="hero-v6-title">
      <div className={styles.heroCopy}>
        <div className={styles.heroTopRow}>
          <span className={styles.heroKicker}>{hero.kicker}</span>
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
          <span className={styles.heroUnderline}>{hero.title}</span>
        </h1>
        <p className={styles.heroSub}>{hero.subtitle}</p>
        <div className={styles.heroActions}>
          <a href={offerHref} className={styles.limeBtn}>
            {isF ? hero.primaryCtaFemale : hero.primaryCtaMale}
          </a>
          <a href="#goals" className={styles.outlineBtn}>
            {hero.secondaryCta}
          </a>
        </div>
        <p className={styles.heroTrust}>{hero.trustStrip}</p>
      </div>
      <HeroVisualPanel isF={isF} hero={hero} />
    </section>
  );
}

function Questions({
  title,
  faqs,
}: {
  readonly title: string;
  readonly faqs: YallaCmsConfig["faqs"];
}) {
  const items = faqs.slice(0, MAX_PUBLIC_FAQS);
  return (
    <section aria-labelledby="bs-faq-title">
      <div className={styles.sectionHead}>
        <h2 id="bs-faq-title" className={styles.sectionTitle}>
          {title}
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
      </div>
      <div className={styles.faqList}>
        {items.map(({ question, answer }) => (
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
  const [selection, setGoal] = useState<LandingGoalId | null>(null);
  const goal = selection ?? "muscle";

  const handleGender = (next: OnlineGender) => {
    setGender(next);
    persistGenderCookie(next);
  };
  const personalizedHref = buildOfferHref(props.offerHref, gender, goal);
  const isF = gender === "female";
  const duration = daysText(props.accessDays);
  const stickyPrice = fill(landingPricing.sticky, { duration, price: props.priceLabel });

  return (
    <div className={styles.page} data-gender={gender}>
      <HeroSection
        gender={gender}
        onGender={handleGender}
        offerHref={personalizedHref}
        hero={props.cms.hero}
      />
      <GoalsSelectorSection selectedGoal={goal} onSelectGoal={setGoal} />
      <WhyYallaStartSection section={props.cms.whySection} />
      <HowItWorksDarkBanner section={props.cms.howSection} />
      <SuggestedWorkoutsSection key={selection ?? "all"} goal={selection} />
      {props.trial}
      <PricingTiersSection
        catalogTiers={props.catalogTiers}
        sharedContent={props.sharedContent}
        highlight={props.highlight}
        gender={gender}
        goal={goal}
        preview={props.preview}
        cmsPricing={props.cms.pricing}
      />
      <Vision2030TrustStrip />
      <Questions title={props.questionsTitle} faqs={props.cms.faqs} />
      <BottomDarkCtaBanner offerHref={personalizedHref} isF={isF} bottomCta={props.cms.bottomCta} />
      <MobileStickyCta priceLabel={stickyPrice} href={personalizedHref} isF={isF} />
    </div>
  );
}
