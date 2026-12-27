import styles from "./check.module.css";

const START = { x: 12, y: 58 };
const BEND = { x: 170, y: 74 };
const END = { x: 308, y: 14 };
const CURVE = `M ${String(START.x)} ${String(START.y)} Q ${String(BEND.x)} ${String(BEND.y)} ${String(END.x)} ${String(END.y)}`;
const DOT = 7;

type Axis = "x" | "y";

/** نقطة على المنحنى التربيعي عند النسبة t. */
function pointAt(t: number, axis: Axis): number {
  const rest = 1 - t;
  return rest * rest * START[axis] + 2 * rest * t * BEND[axis] + t * t * END[axis];
}

/** مضمار الشعار مقياسًا للتقدم: شرطة صفراء لكل سؤال أُجيب، ونقطة العدّاء عند آخرها. زخرفي؛ العدد مكتوب نصًّا. */
export function CheckTrack({ done, total }: { readonly done: number; readonly total: number }) {
  const at = done / total;
  const x = pointAt(at, "x");
  const y = pointAt(at, "y");
  return (
    <svg className={styles.track} viewBox="0 0 320 84" aria-hidden="true" focusable="false">
      <path className={styles.lane} d={CURVE} />
      <path className={styles.laneDashes} d={CURVE} />
      <circle
        className={styles.runner}
        r={DOT}
        style={{ transform: `translate(${String(x)}px, ${String(y)}px)` }}
      />
    </svg>
  );
}
