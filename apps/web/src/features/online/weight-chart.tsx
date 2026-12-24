import styles from "./weight-chart.module.css";

export interface WeightPoint {
  readonly day: string;
  readonly kg: number;
}

const CHART_WIDTH = 420;
const CHART_HEIGHT = 148;
const PAD_X = 28;
const PAD_Y = 22;
const POINT_RADIUS = 5;
const MIN_SPAN = 1;
const DELTA_DECIMALS = 1;

function formatDelta(firstKg: number, latestKg: number): string {
  const diff = Number((latestKg - firstKg).toFixed(DELTA_DECIMALS));
  if (diff === 0) return "ثابت (0 كجم)";
  return diff > 0 ? `+${String(diff)} كجم` : `${String(diff)} كجم`;
}

function computeChartGeometry(points: readonly WeightPoint[]) {
  const ordered = [...points];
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
  const first = coords[0];
  const latest = coords.at(-1);
  const firstKg = first?.kg ?? 0;
  const latestKg = latest?.kg ?? 0;
  const firstDay = first?.day ?? "";
  const latestDay = latest?.day ?? "";
  const deltaText = coords.length > 1 ? formatDelta(firstKg, latestKg) : "أول قياس مسجّل";
  return { coords, polyline, minVal, maxVal, firstKg, latestKg, firstDay, latestDay, deltaText };
}

/**
 * مخطط بياني خطي لتطور الوزن الأسبوعي مع مؤشر التغير ومحور مرجعي وبديل نصي واضح للوصول (YS-06).
 */
export function WeightTrendChart({ points }: { readonly points: readonly WeightPoint[] }) {
  if (points.length === 0) return null;
  const { coords, polyline, minVal, maxVal, firstKg, latestKg, firstDay, latestDay, deltaText } =
    computeChartGeometry(points);

  return (
    <figure className={styles.wrap}>
      <div className={styles.head}>
        <span className={styles.rangeMeta} dir="ltr">
          {minVal}–{maxVal} kg
        </span>
        <span className={styles.deltaBadge}>{deltaText}</span>
      </div>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
        role="img"
        aria-label={`تطور الوزن من ${String(firstKg)} كجم إلى ${String(latestKg)} كجم`}
      >
        <line
          className={styles.gridLine}
          x1={PAD_X}
          y1={PAD_Y}
          x2={CHART_WIDTH - PAD_X}
          y2={PAD_Y}
        />
        <line
          className={styles.gridLine}
          x1={PAD_X}
          y1={CHART_HEIGHT - PAD_Y}
          x2={CHART_WIDTH - PAD_X}
          y2={CHART_HEIGHT - PAD_Y}
        />
        {coords.length > 1 && <polyline className={styles.line} points={polyline} />}
        {coords.map((c) => (
          <circle key={c.day} className={styles.dot} cx={c.x} cy={c.y} r={POINT_RADIUS}>
            <title>{`${c.day}: ${String(c.kg)} kg`}</title>
          </circle>
        ))}
      </svg>
      <div className={styles.axisDates} dir="ltr">
        <span>{firstDay}</span>
        <span>{latestDay}</span>
      </div>
      <figcaption className={styles.caption}>
        آخر قياس: <strong>{latestKg} كجم</strong> ({latestDay}) · عدد القياسات المسجّلة:{" "}
        {coords.length}
      </figcaption>
    </figure>
  );
}
