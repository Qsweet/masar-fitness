"use client";

import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import styles from "./landing-proof.module.css";

interface MemberStory {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly tag: string;
  readonly result: string;
  readonly quote: string;
}

const MALE_STORIES: readonly MemberStory[] = [
  {
    id: "m1",
    name: "عبدالله الشمري",
    city: "الرياض · عمل مكتبي",
    tag: "حرق الدهون",
    result: "-4.2 كجم خلال 42 يومًا",
    quote: "أكثر شي فرق معي إن التمرين 22 دقيقة في البيت والوجبات من أكلنا العادي بدون تعقيد.",
  },
  {
    id: "m2",
    name: "فهد الغامدي",
    city: "جدة · 38 سنة",
    tag: "القوة واللياقة",
    result: "طاقة أعلى وتخلّص من شد الظهر",
    quote: "كنت أنقطع من النادي كل أسبوعين، هنا التوأم الرقمي يضبط لي الإيقاع يوم بيوم.",
  },
  {
    id: "m3",
    name: "تركي الحربي",
    city: "الدمام · 29 سنة",
    tag: "بناء العضل",
    result: "+1.1 كجم عضل صافٍ",
    quote: "قائمة المقاضي الأسبوعية وخصومات المتجر غطّت عليّ وقت وتكلفة كثيرة.",
  },
];

const FEMALE_STORIES: readonly MemberStory[] = [
  {
    id: "f1",
    name: "سارة العتيبي",
    city: "الرياض · 32 سنة",
    tag: "نحت وشدّ القوام",
    result: "-4 سم محيط الخصر في 6 أسابيع",
    quote: "أخيراً برنامج يحسسني إنه مصمّم لي فعلاً؛ تمارين لطيفة في البيت ونتيجة واضحة بالمقاس.",
  },
  {
    id: "f2",
    name: "نورة الدوسري",
    city: "جدة · ما بعد الولادة",
    tag: "تعافٍ آمن والرضاعة",
    result: "شدّ تدريجي وطاقة بدون حرمان",
    quote:
      "وضع ما بعد الولادة والرضاعة طمّنني جداً؛ السعرات كافية والتمارين آمنة ولطيفة على البطن.",
  },
  {
    id: "f3",
    name: "ريم القحطاني",
    city: "الخبر · عمل مكتبي",
    tag: "حرق الدهون",
    result: "-3.1 كجم ونوم أعمق",
    quote: "20 دقيقة قبل الدوام مع وجبات محسوبة ومقاضي جاهزة خلت الالتزام سهل جداً.",
  },
];

const COMPARE_ROWS: readonly {
  readonly label: string;
  readonly yalla: string;
  readonly trainer: string;
  readonly gym: string;
}[] = [
  {
    label: "التكلفة الفعلية",
    yalla: "دفعة واحدة بلا تجديد",
    trainer: "1,800–3,000 ر.س / شهر",
    gym: "500–900 ر.س / شهر",
  },
  {
    label: "تخصيص العمر والجنس والحالة",
    yalla: "تلقائي (شامل الحمل والمكتب)",
    trainer: "حسب خبرة المدرب",
    gym: "عام للجميع",
  },
  {
    label: "وجبات سعودية + مقاضي",
    yalla: "مشمول ومُعايَر لوزنك",
    trainer: "غالباً بتكلفة إضافية",
    gym: "غير مشمول",
  },
  {
    label: "خصومات متجر الشركاء",
    yalla: "مفتوحة لك فور الاشتراك",
    trainer: "غير متوفرة",
    gym: "محدودة",
  },
];

function CompareCard({
  isF,
  priceLabel,
  offerHref,
}: {
  readonly isF: boolean;
  readonly priceLabel: string;
  readonly offerHref: string;
}) {
  return (
    <div className={styles.compareCard}>
      <div className={styles.compareHead}>
        <h3>لماذا يلا ستارت أوفر وأذكى من البدائل التقليدية؟</h3>
        <span className={styles.pricePill}>{priceLabel} · دفعة واحدة</span>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>الميزة</th>
              <th className={styles.yallaCol}>يلا ستارت</th>
              <th>مدرب شخصي</th>
              <th>نادي تقليدي</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE_ROWS.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className={styles.yallaCell}>✓ {row.yalla}</td>
                <td>{row.trainer}</td>
                <td>{row.gym}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.assuranceBar}>
        <span>
          ✓ دفعة واحدة بلا تجديد تلقائي · ✓ دخول فوري بضغطة · ✓ خصومات متجر الشركاء مفتوحة لك
        </span>
        <Link href={offerHref} className={styles.cta}>
          {isF ? "ابدئي خطتكِ الآن ←" : "ابدأ خطتك الآن ←"}
        </Link>
      </div>
    </div>
  );
}

export function LandingProof({
  gender,
  priceLabel,
  offerHref,
}: {
  readonly gender: OnlineGender;
  readonly priceLabel: string;
  readonly offerHref: string;
}) {
  const isF = gender === "female";
  const stories = isF ? FEMALE_STORIES : MALE_STORIES;

  return (
    <section className={styles.wrap} data-gender={gender} aria-labelledby="proof-title">
      <div className={styles.head}>
        <span className={styles.kicker}>تجارب حقيقية وقيمة لا تُقارن</span>
        <h2 id="proof-title" className={styles.title}>
          {isF
            ? "نتائج حقيقية لنساء بدأن من البيت في 20 دقيقة يوميًا"
            : "نتائج حقيقية لمشتركين بدؤوا من البيت في 20 دقيقة يوميًا"}
        </h2>
      </div>
      <div className={styles.storiesGrid}>
        {stories.map((story) => (
          <article key={story.id} className={styles.storyCard}>
            <div className={styles.storyTop}>
              <div>
                <strong>{story.name}</strong>
                <span>{story.city}</span>
              </div>
              <span className={styles.tag}>{story.tag}</span>
            </div>
            <p className={styles.result}>{story.result}</p>
            <p className={styles.quote}>«{story.quote}»</p>
          </article>
        ))}
      </div>
      <CompareCard isF={isF} priceLabel={priceLabel} offerHref={offerHref} />
    </section>
  );
}
