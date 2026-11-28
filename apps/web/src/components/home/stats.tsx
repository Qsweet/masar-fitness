import type { SettingValues } from "@masar/domain";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { RatingView } from "./home-view";
import styles from "./stats.module.css";

interface StatsProps {
  readonly dictionary: Dictionary;
  readonly facts: SettingValues["club.facts"];
  /** null حتى يدخل المالك تقييم Google بتاريخه. */
  readonly rating: RatingView | null;
}

interface StatItem {
  readonly value: string;
  readonly label: string;
}

/** ما يُعرض من الأرقام: ما أُدخل وأُكِّد وحده (ADMIN_A3_CONTENT §5.1). */
export function statItems({ dictionary, facts, rating }: StatsProps): StatItem[] {
  const { stats, about } = dictionary;
  return [
    { value: facts.foundedYear, label: stats.founded },
    ...(rating === null
      ? []
      : [
          { value: rating.value, label: stats.rating },
          { value: rating.countValue, label: stats.reviews },
        ]),
    ...(facts.machinesOver === ""
      ? []
      : [
          {
            value: fill(about.statValue, { count: facts.machinesOver }),
            label: stats.machines,
          },
        ]),
  ];
}

const MIN_ITEMS = 2;

/**
 * شريط الأرقام من إعدادَي `club.facts` و`club.rating`: سنة التأسيس، وتقييم Google وعدد مراجعاته بمصدرهما
 * وتاريخ قراءتهما، وعدد أجهزة صالة الحديد. الرقم غير المُدخل لا يُعرض، والشريط لا يُرسم برقم واحد.
 */
export function Stats(props: StatsProps) {
  const { dictionary, rating } = props;
  const { stats } = dictionary;
  const items = statItems(props);
  if (items.length < MIN_ITEMS) {
    return null;
  }
  return (
    <section className={styles.band} aria-labelledby="stats-title">
      <div className="container">
        <h2 id="stats-title" className="sr-only">
          {stats.title}
        </h2>
        <dl className={styles.list}>
          {items.map((item) => (
            <div key={item.label} className={styles.item}>
              <dt className={styles.label}>{item.label}</dt>
              <dd className={styles.value} dir="ltr">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
        {rating === null ? null : (
          <p className={styles.source}>{fill(stats.source, { date: rating.date })}</p>
        )}
      </div>
    </section>
  );
}
