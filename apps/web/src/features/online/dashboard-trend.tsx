import styles from "./bento-today-dashboard.module.css";

const WIDTH = 184;
const HEIGHT = 48;
const PAD = 6;
const MIN_POINTS = 2;

export function Trend({
  values,
  label,
}: {
  readonly values: readonly number[];
  readonly label: string;
}) {
  if (values.length < MIN_POINTS) return null;
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const points = values.map((v, i) => ({
    x: PAD + (WIDTH * i) / (values.length - 1),
    y: PAD + (range ? HEIGHT * (1 - (v - min) / range) : HEIGHT / MIN_POINTS),
  }));
  const line = points.map(({ x, y }) => [x, y].join(",")).join(" ");
  return (
    <svg className={styles.trend} viewBox="0 0 196 60" role="img" aria-label={label}>
      <polygon fill="currentColor" opacity=".12" points={`6,60 ${line} 190,60`} />
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
        points={line}
      />
      {points.map(({ x, y }) => (
        <circle key={x} cx={x} cy={y} r="3.4" fill="currentColor" />
      ))}
    </svg>
  );
}
