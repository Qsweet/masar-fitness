import styles from "./weight-chart.module.css";

export interface WeightPoint {
  readonly day: string;
  readonly kg: number;
}

const CHART_WIDTH = 420;
const CHART_HEIGHT = 140;
const PAD_X = 24;
const PAD_Y = 20;
const POINT_RADIUS = 5;
const MIN_SPAN = 1;

/**
 * مخطط بياني خطي لتطور الوزن الأسبوعي مع بديل نصي واضح للوصول (AZM-06).
 */
export function WeightTrendChart({ points }: { readonly points: readonly WeightPoint[] }) {
  if (points.length === 0) return null;
  const ordered = [...points].reverse();
  const values = ordered.map((p) => p.kg);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(MIN_SPAN, maxVal - minVal);
  const usableW = CHART_WIDTH - PAD_X * 2;
  const usableH = CHART_HEIGHT - PAD_Y * 2;

  const coords = ordered.map((pt, idx) => {
    const x =
      ordered.length === 1 ? CHART_WIDTH / 2 : PAD_X + (idx / (ordered.length - 1)) * usableW;
    const y = PAD_Y + usableH - ((pt.kg - minVal) / span) * usableH;
    return { ...pt, x, y };
  });

  const polyline = coords
    .map((c) => `${String(Math.round(c.x))},${String(Math.round(c.y))}`)
    .join(" ");
  const latest = coords.at(-1);
  const first = coords[0];

  return (
    <figure className={styles.wrap}>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
        role="img"
        aria-label={`تطور الوزن من ${String(first?.kg ?? 0)} كجم إلى ${String(latest?.kg ?? 0)} كجم`}
      >
        <line
          className={styles.gridLine}
          x1={PAD_X}
          y1={CHART_HEIGHT - PAD_Y}
          x2={CHART_WIDTH - PAD_X}
          y2={CHART_HEIGHT - PAD_Y}
        />
        {coords.length > 1 && <polyline className={styles.line} points={polyline} />}
        {coords.map((c) => (
          <circle key={c.day} className={styles.dot} cx={c.x} cy={c.y} r={POINT_RADIUS} />
        ))}
      </svg>
      <figcaption className={styles.caption}>
        آخر قياس: <strong>{latest?.kg} كجم</strong> ({latest?.day}) · عدد القياسات المسجّلة:{" "}
        {coords.length}
      </figcaption>
    </figure>
  );
}
