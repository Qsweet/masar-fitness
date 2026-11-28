import { COUNT_UP_ATTRIBUTE } from "@/components/motion/count-up";
import { revealProps } from "@/components/motion/reveal-props";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
import type { RatingView } from "./home-view";
import { starsFillRatio, statViews, type StatsInput, type StatView } from "./stats-view";
import styles from "./stats.module.css";

const SOURCE_ID = "stats-source";
const STAR_COUNT = 5;
const STAR_SIZE = 24;
const STAR_PATH =
  "M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 17.6 6.1 20.8l1.2-6.6L2.5 9.5l6.6-.9L12 2.5z";
/** الشريط لا يُرسم برقم واحد (القرار 101): دون رقمين لا قسم. */
const MIN_ITEMS = 2;

interface StatItem {
  readonly value: string;
  readonly label: string;
}

/** ما يُعرض من الأرقام نصًّا: ما أُدخل وأُكِّد وحده (ADMIN_A3_CONTENT §5.1). */
export function statItems(input: StatsInput): StatItem[] {
  return statViews(input).map((stat) => ({
    value: `${stat.prefix}${stat.text}${stat.suffix}`,
    label: stat.label,
  }));
}

/**
 * صف خمس نجوم بامتلاء جزئي (4.5 من 5): نجوم فارغة، وفوقها النجوم نفسها صفراء مقصوصة بعرض النسبة.
 * القصّ بسمة `width` على مستطيل القناع (سمة SVG لا نمط مضمّن). البديل النصي على الصورة كلها.
 */
function Stars({ rating, label }: { readonly rating: RatingView; readonly label: string }) {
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
          <rect width={width * starsFillRatio(rating)} height={STAR_SIZE} />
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
  /** صف النجوم لخانة التقييم، أو لا شيء */
  readonly stars: React.ReactNode;
}

function StatTile({ stat, sourceMark, stars }: StatTileProps) {
  return (
    <div className={cx(styles.item, stat.fromGoogle && styles.google)} data-stat={stat.id}>
      <dt className={styles.label}>{stat.label}</dt>
      <dd className={styles.value} aria-describedby={stat.fromGoogle ? SOURCE_ID : undefined}>
        {stat.fromGoogle ? <span className={styles.mark}>{sourceMark}</span> : null}
        <StatNumber stat={stat} />
        {stat.id === "rating" ? stars : null}
      </dd>
    </div>
  );
}

/**
 * شريط الأرقام (القراران 101 و113): خانات هادئة متوازنة من إعدادَي `club.facts` و`club.rating`
 * المنشورين: سنة التأسيس، وتقييم Google وعدد مراجعاته بوسم مصدرهما وسطر تاريخ قراءتهما، وعدد أجهزة
 * صالة الحديد. الرقم غير المُدخل لا خانة له، والشريط لا يُرسم دون رقمين، وسطر التاريخ مع التقييم وحده.
 */
export function Stats(props: StatsInput) {
  const { dictionary, rating } = props;
  const { stats } = dictionary;
  const views = statViews(props);
  if (views.length < MIN_ITEMS) {
    return null;
  }
  const stars =
    rating === null ? null : (
      <Stars
        rating={rating}
        label={fill(stats.stars, { value: rating.value, outOf: String(rating.outOf) })}
      />
    );
  return (
    <section id="stats" className={styles.band} aria-labelledby="stats-title">
      <div className="container">
        <h2 id="stats-title" className="sr-only">
          {stats.title}
        </h2>
        <div className={styles.grid} data-count={views.length}>
          <dl className={styles.list} {...revealProps("stagger")}>
            {views.map((stat) => (
              <StatTile key={stat.id} stat={stat} sourceMark={stats.sourceMark} stars={stars} />
            ))}
          </dl>
          {rating === null ? null : (
            <p id={SOURCE_ID} className={styles.source}>
              {fill(stats.source, { date: rating.date })}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
