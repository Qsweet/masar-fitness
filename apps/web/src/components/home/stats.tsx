import { COUNT_UP_ATTRIBUTE } from "@/components/motion/count-up";
import { revealProps } from "@/components/motion/reveal-props";
import { GOOGLE_RATING } from "@/config/club-facts";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import type { RatingView } from "./home-view";
import { starsFillRatio, statViews, type StatView } from "./stats-view";
import styles from "./stats.module.css";

interface StatsProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly rating: RatingView;
}

const SOURCE_ID = "stats-source";
const STAR_COUNT = 5;
const STAR_SIZE = 24;
const STAR_PATH =
  "M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 17.6 6.1 20.8l1.2-6.6L2.5 9.5l6.6-.9L12 2.5z";

/**
 * صف خمس نجوم بامتلاء جزئي (4.5 من 5): نجوم فارغة، وفوقها النجوم نفسها صفراء مقصوصة بعرض النسبة.
 * القصّ بسمة `width` على مستطيل القناع (سمة SVG لا نمط مضمّن). البديل النصي على الصورة كلها.
 */
function Stars({ label }: { readonly label: string }) {
  const width = STAR_COUNT * STAR_SIZE;
  const stars = Array.from({ length: STAR_COUNT }, (_, index) => (
    <path key={index} d={STAR_PATH} transform={`translate(${String(index * STAR_SIZE)} 0)`} />
  ));
  return (
    <svg
      className={styles.stars}
      viewBox={`0 0 ${String(width)} ${String(STAR_SIZE)}`}
      role="img"
      aria-label={label}
      direction="ltr"
    >
      <defs>
        <clipPath id="stats-stars-fill">
          <rect width={width * starsFillRatio()} height={STAR_SIZE} />
        </clipPath>
      </defs>
      <g className={styles.starsEmpty}>{stars}</g>
      <g className={styles.starsFull} clipPath="url(#stats-stars-fill)">
        {stars}
      </g>
    </svg>
  );
}

/** الرقم: القيمة النهائية نصًّا من الخادم؛ سمات العدّ تجعله يتصاعد مرة عند دخوله الشاشة (motion/count-up). */
function StatNumber({ stat }: { readonly stat: StatView }) {
  const counting =
    stat.count === null
      ? {}
      : {
          [COUNT_UP_ATTRIBUTE]: "",
          "data-countup-to": String(stat.count.to),
          "data-countup-decimals": String(stat.count.decimals),
        };
  return (
    <span className={styles.figure} dir="ltr">
      {stat.prefix === "" ? null : <span className={styles.affix}>{stat.prefix}</span>}
      <span className={styles.number} {...counting}>
        {stat.text}
      </span>
      {stat.suffix === "" ? null : <span className={styles.affix}>{stat.suffix}</span>}
    </span>
  );
}

interface StatTileProps {
  readonly stat: StatView;
  readonly sourceMark: string;
  readonly starsLabel: string;
}

function StatTile({ stat, sourceMark, starsLabel }: StatTileProps) {
  return (
    <div className={cx(styles.item, stat.fromGoogle && styles.google)}>
      <dt className={styles.label}>{stat.label}</dt>
      <dd className={styles.value} aria-describedby={stat.fromGoogle ? SOURCE_ID : undefined}>
        {stat.fromGoogle ? <span className={styles.mark}>{sourceMark}</span> : null}
        <StatNumber stat={stat} />
        {stat.id === "rating" ? <Stars label={starsLabel} /> : null}
      </dd>
    </div>
  );
}

/**
 * شريط الأرقام (القرار S12): أربع خانات هادئة متوازنة (4 على سطح المكتب، 2×2 على الهاتف). حقائق من
 * مصدرها القائم فقط (docs/CLUB_FACTS.md): سنة التأسيس، وتقييم Google وعدد مراجعاته بوسم مصدرهما وسطر
 * تاريخ قراءتهما، وعدد أجهزة صالة الحديد. لا أعداد أعضاء ولا مدربين غير مؤكدة.
 */
export function Stats({ locale, dictionary, rating }: StatsProps) {
  const { stats } = dictionary;
  const starsLabel = fill(stats.stars, { value: rating.value, outOf: String(rating.outOf) });
  return (
    <section id="stats" className={styles.band} aria-labelledby="stats-title">
      <div className="container">
        <h2 id="stats-title" className="sr-only">
          {stats.title}
        </h2>
        <div className={styles.grid}>
          <dl className={styles.list} {...revealProps("stagger")}>
            {statViews(dictionary, rating).map((stat) => (
              <StatTile
                key={stat.id}
                stat={stat}
                sourceMark={stats.sourceMark}
                starsLabel={starsLabel}
              />
            ))}
          </dl>
          <p id={SOURCE_ID} className={styles.source}>
            {fill(stats.source, { date: formatDate(GOOGLE_RATING.readOn, locale) })}
          </p>
        </div>
      </div>
    </section>
  );
}
