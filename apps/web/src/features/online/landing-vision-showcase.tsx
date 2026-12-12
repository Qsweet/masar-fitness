"use client";

import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import styles from "./landing-vision-showcase.module.css";

interface PillarItem {
  readonly step: string;
  readonly tag: string;
  readonly title: string;
  readonly desc: string;
  readonly points: readonly string[];
}

function getPillars(isF: boolean): readonly PillarItem[] {
  return [
    {
      step: "الجلسة الأولى",
      tag: "تقييم قوام وتناسق",
      title: isF ? "تقييم جسمكِ وقوامكِ بالصوت الذكي قبل أول تمرين" : "تقييم جسمك وقوامك بالصوت الذكي قبل أول تمرين",
      desc: "لا نبدأ بتمارين عشوائية — يلتقط النظام لقطة أمامية وجانبية بتوجيه صوتي عربي حي لتحديد أولوياتك العضلية وإضافة إحماء تصحيحي مخصص لبرنامجك.",
      points: [
        "رصد استواء الكتفين، الحوض، الركبتين، واستقامة الظهر",
        "إضافة إحماء تصحيحي (3 دقائق) تلقائياً في تمرينك اليومي",
        "مقارنة تطورك بين اليوم 1 واليوم 21 واليوم 42",
      ],
    },
    {
      step: "أثناء التمرين",
      tag: "33 نقطة ثلاثية الأبعاد",
      title: "متابعة ذكية بالكاميرا + مسار الإيقاع 3-1-1",
      desc: "يعمل بكاميرا جوالك أو اللابتوب ليعدّ تكراراتك تلقائياً بدقة 3D، يوجّهك صوتياً كمدرب واقف أمامك، ويعتمد التكرارات مباشرة في مسجّل جولاتك.",
      points: [
        "توجيه صوتي فوري للعمق واستقامة الظهر بدون تعقيد",
        "مسار إيقاع كينتيك 3-1-1 يضبط سرعة النزول والصعود",
        "تقرير فوري لكل تكرار + 3 نقاط عملية للجلسة القادمة",
      ],
    },
    {
      step: "قبل كل جلسة",
      tag: "بدون ساعة ذكية",
      title: "قياس النبض والاستشفاء العصبي بالكاميرا (rPPG)",
      desc: "خلال 16 ثانية فقط أمام الكاميرا، يقيس النظام نبض القلب (BPM) وتقلّب النبض (HRV) ليخبرك بجاهزية جسمك اليوم دون الحاجة لأي ساعة ذكية.",
      points: [
        "استخراج حيوي فوري للنبض ومؤشر الجاهزية اليومية",
        "توصية واضحة لشدة التمرين أو الحاجة للاستشفاء",
        "تحليل محلي بالكامل على جهازك بخصوصية 100%",
      ],
    },
  ];
}

function VisionPillarCard({ item }: { readonly item: PillarItem }) {
  return (
    <article className={styles.featureCard}>
      <div className={styles.cardTop}>
        <span className={styles.stepTag}>{item.step}</span>
        <span className={styles.metricPill}>{item.tag}</span>
      </div>
      <h3 className={styles.cardTitle}>{item.title}</h3>
      <p className={styles.cardDesc}>{item.desc}</p>
      <ul className={styles.cardPoints}>
        {item.points.map((pt) => (
          <li key={pt}>
            <span className={styles.pointDot} aria-hidden="true" />
            <span>{pt}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function VisionTrustStrip({ isF, offerHref }: { readonly isF: boolean; readonly offerHref: string }) {
  return (
    <div className={styles.trustStrip}>
      <div className={styles.trustList}>
        <span className={styles.trustItem}>
          <span className={styles.trustDot} aria-hidden="true" />
          <span>إشراف ومراجعة خاصة من مدربين مختصين</span>
        </span>
        <span className={styles.trustItem}>
          <span className={styles.trustDot} aria-hidden="true" />
          <span>خصوصية 100% على جهازك — 0 فيديو يُرفع</span>
        </span>
        <span className={styles.trustItem}>
          <span className={styles.trustDot} aria-hidden="true" />
          <span>يعمل بكاميرا الجوال أو اللابتوب بدون ساعة ذكية</span>
        </span>
      </div>
      <Link className="mo-primary" href={offerHref}>
        {isF ? "ابدئي تقييم جسمكِ الأول الآن ←" : "ابدأ تقييم جسمك الأول الآن ←"}
      </Link>
    </div>
  );
}

export function LandingVisionShowcase({
  gender,
  offerHref,
}: {
  readonly gender: OnlineGender;
  readonly offerHref: string;
}) {
  const isF = gender === "female";
  const pillars = getPillars(isF);

  return (
    <section
      id="vision-coach"
      className={styles.section}
      aria-labelledby="vision-showcase-title"
    >
      <div className={styles.header}>
        <div className={styles.badgeRow}>
          <span className={styles.exclusiveBadge}>
            <Icon name="spark" />
            <span>تُفتح فور تفعيل حسابك · حصرية للمشتركين</span>
          </span>
          <span className={styles.supervisionBadge}>
            بإشراف مدربين معتمدين · وليس ذكاءً اصطناعياً لوحده
          </span>
        </div>

        <h2 id="vision-showcase-title" className={styles.title}>
          ما نتركك لحالك أبداً —{" "}
          <span className={styles.titleAccent}>مدربين حقيقيين + عين ذكية بـ 33 نقطة</span>
        </h2>

        <p className={styles.lead}>
          أكبر سبب للانقطاع إنك تتمرّن لحالك بدون ما أحد يصحّح لك أو يتابعك. في يلا ستارت نجمع{" "}
          <strong>إشراف ومراجعة مدربين معتمدين</strong> مع كاميرا ذكية تعمل محلياً على جوالك
          بالصوت السعودي — <strong>تُفتح لك بالكامل فور التفعيل</strong> بخصوصية 100% دون رفع أي
          فيديو.
        </p>
      </div>

      <div className={styles.cardsGrid}>
        {pillars.map((item) => (
          <VisionPillarCard key={item.step} item={item} />
        ))}
      </div>

      <VisionTrustStrip isF={isF} offerHref={offerHref} />
    </section>
  );
}
