"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { YallaCmsConfig } from "@/server/online/cms";
import styles from "./landing-v6.module.css";

export type LandingGoalId = "fat_loss" | "muscle" | "fitness" | "lifestyle";

const GOALS: readonly {
  readonly id: LandingGoalId;
  readonly title: string;
  readonly sub: string;
  readonly icon: IconName;
}[] = [
  { id: "fat_loss", title: "خسارة الوزن", sub: "حرق دهون مستدام بلا حرمان", icon: "flame" },
  { id: "muscle", title: "بناء العضلات", sub: "زيادة القوة والكتلة العضلية", icon: "award" },
  { id: "fitness", title: "رفع اللياقة", sub: "طاقة أعلى وتحمل يومي أقوى", icon: "spark" },
  { id: "lifestyle", title: "تحسين نمط الحياة", sub: "روتين صحي متوازن ومرن", icon: "check" },
];

type WorkoutCategory = "all" | "fat_loss" | "muscle" | "fitness" | "warmup";

const WORKOUT_FILTERS: readonly { readonly id: WorkoutCategory; readonly label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "fat_loss", label: "لخسارة الدهون" },
  { id: "muscle", label: "لبناء العضلات" },
  { id: "fitness", label: "للياقة" },
  { id: "warmup", label: "للإحماء" },
];

const SAMPLE_WORKOUTS: readonly {
  readonly id: string;
  readonly category: WorkoutCategory;
  readonly title: string;
  readonly duration: string;
  readonly level: string;
  readonly image: string;
}[] = [
  {
    id: "squat",
    category: "fat_loss",
    title: "سكوات وتقوية الجزء السفلي",
    duration: "15 دقيقة",
    level: "متوسط",
    image: "/online/yalla-start-squat-twin.jpg",
  },
  {
    id: "hiit",
    category: "fitness",
    title: "كارديو عالي الكثافة (HIIT)",
    duration: "25 دقيقة",
    level: "متقدم",
    image: "/online/training.webp",
  },
  {
    id: "upper",
    category: "muscle",
    title: "صدر وأكتاف وقوة الجذع",
    duration: "35 دقيقة",
    level: "متوسط",
    image: "/online/yalla-start-hero-pro.jpg",
  },
  {
    id: "mobility",
    category: "warmup",
    title: "إطالات ومرونة واستشفاء",
    duration: "15 دقيقة",
    level: "سهل",
    image: "/online/first-day.webp",
  },
];

export function GoalsSelectorSection({
  selectedGoal,
  onSelectGoal,
}: {
  readonly selectedGoal: LandingGoalId;
  readonly onSelectGoal: (goal: LandingGoalId) => void;
}) {
  return (
    <section id="goals" aria-labelledby="goals-title">
      <div className={styles.sectionHead}>
        <h2 id="goals-title" className={styles.sectionTitle}>
          اختر هدفك وابدأ الآن
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
      </div>
      <div className={styles.goalsGrid} style={{ marginTop: "1.25rem" }}>
        {GOALS.map((goal) => (
          <button
            key={goal.id}
            type="button"
            className={cx(styles.goalCard, selectedGoal === goal.id && styles.goalCardActive)}
            aria-pressed={selectedGoal === goal.id}
            onClick={() => {
              onSelectGoal(goal.id);
            }}
          >
            <span className={styles.iconTile} aria-hidden="true">
              <Icon name={goal.icon} />
            </span>
            <strong>{goal.title}</strong>
            <span>{goal.sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const FEATURE_ICONS: readonly IconName[] = ["spark", "user", "check", "award", "flame", "home"];

export function WhyYallaStartSection({
  section,
}: {
  readonly section: YallaCmsConfig["whySection"];
}) {
  return (
    <section id="features" aria-labelledby="why-title">
      <div className={styles.sectionHead}>
        <h2 id="why-title" className={styles.sectionTitle}>
          {section.title}
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
        <p className={styles.sectionSub}>{section.subtitle}</p>
      </div>
      <div className={styles.featuresGrid} style={{ marginTop: "1.25rem" }}>
        {section.items.map((item, idx) => (
          <article key={item.title} className={styles.featureCard}>
            <span className={styles.iconTile} aria-hidden="true">
              <Icon name={FEATURE_ICONS[idx] ?? "spark"} />
            </span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.desc}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function HowItWorksDarkBanner({
  section,
}: {
  readonly section: YallaCmsConfig["howSection"];
}) {
  return (
    <section className={styles.darkStepsBanner} aria-labelledby="how-it-works-title">
      <div>
        <h2 id="how-it-works-title" className={styles.darkStepsHead}>
          {section.title}
        </h2>
        <ol className={styles.stepsRow}>
          {section.steps.map((step, idx) => (
            <li key={step.title} className={styles.stepItem}>
              <span className={styles.stepNum} aria-hidden="true">
                {String(idx + 1)}
              </span>
              <h3>{step.title}</h3>
              <p>{step.desc}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.torsoFrame}>
        <Image
          src={section.torsoImage}
          alt="تحليل جسم ثلاثي الأبعاد بالذكاء الاصطناعي في يلا ستارت"
          width={640}
          height={480}
          className={styles.torsoImg}
        />
      </div>
    </section>
  );
}

export function SuggestedWorkoutsSection({ offerHref }: { readonly offerHref: string }) {
  const [activeCat, setActiveCat] = useState<WorkoutCategory>("all");
  const visibleWorkouts =
    activeCat === "all" ? SAMPLE_WORKOUTS : SAMPLE_WORKOUTS.filter((w) => w.category === activeCat);

  return (
    <section id="workouts" aria-labelledby="workouts-title">
      <div className={styles.sectionHead}>
        <h2 id="workouts-title" className={styles.sectionTitle}>
          تمارينك المقترحة
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
      </div>
      <div
        className={styles.filterPills}
        style={{ marginTop: "1rem" }}
        role="tablist"
        aria-label="تصنيفات التمارين"
      >
        {WORKOUT_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={activeCat === f.id}
            className={cx(styles.filterPill, activeCat === f.id && styles.filterPillActive)}
            onClick={() => {
              setActiveCat(f.id);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className={styles.workoutsGrid} style={{ marginTop: "1.15rem" }}>
        {visibleWorkouts.map((w) => (
          <article key={w.id} className={styles.workoutCard}>
            <div className={styles.workoutThumb}>
              <Image src={w.image} alt={w.title} width={480} height={300} />
              <span className={styles.playCircle} aria-hidden="true">
                ▶
              </span>
            </div>
            <div className={styles.workoutBody}>
              <h3>{w.title}</h3>
              <div className={styles.workoutMeta}>
                <span>{w.duration}</span>
                <span>{w.level}</span>
              </div>
              <Link href={offerHref} className={styles.softLimeBtn}>
                افتح التمرين مع خطتك ▶
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
