import styles from "./hero.module.css";

/**
 * مسار الليزر الأمامي المطابق لحافة الرياضي في hero-athlete.jpg (1376x768):
 * الجبين ← الأنف ← الذقن ← الرقبة ← الصدر ← الجذع.
 */
const FRONT_CONTOUR =
  "M412 60 C428 74 446 98 460 124 C468 140 482 154 481 168 C479 178 476 184 481 194 C480 212 485 228 484 242 C468 254 448 260 437 268 C432 286 422 306 422 324 C438 342 464 360 475 386 C484 416 498 450 502 486 C498 504 482 518 480 542 C479 586 483 640 490 692 C494 718 500 740 504 756";

/**
 * مسار الليزر الخلفي الناعم على حافة الكتف والذراع اليسرى:
 * المعصم ← الساعد ← العضلة الخلفية ← الكتف ← الرقبة.
 */
const ARM_CONTOUR =
  "M238 754 C232 708 224 662 222 612 C219 564 212 522 208 482 C205 438 214 396 226 358 C242 326 276 302 332 278";

const PATH_LENGTH = 100;

/**
 * أثر ليزر بيوميكانيكي فائق النعومة ينساب ببطء على حواف جسم الرياضي في الواجهة الرئيسية
 * بتطابق هندسي كامل (`preserveAspectRatio="xMinYMid slice"`) وبصفر JavaScript.
 */
export function HeroLaserContour() {
  return (
    <svg
      className={styles.laserContour}
      viewBox="0 0 1376 768"
      preserveAspectRatio="xMinYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <filter id="hero-laser-glow" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="4.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* أثر خافت جدًا للتوهج الخارجي + شعاع ليزر ذهبي ناعم ينساب ببطء على الحافة الأمامية */}
      <path
        d={FRONT_CONTOUR}
        pathLength={PATH_LENGTH}
        className={styles.laserGoldGlow}
        filter="url(#hero-laser-glow)"
      />
      <path d={FRONT_CONTOUR} pathLength={PATH_LENGTH} className={styles.laserGoldCore} />
      {/* شعاع سماوي هادئ ينساب على حافة الذراع والكتف */}
      <path
        d={ARM_CONTOUR}
        pathLength={PATH_LENGTH}
        className={styles.laserCyanGlow}
        filter="url(#hero-laser-glow)"
      />
      <path d={ARM_CONTOUR} pathLength={PATH_LENGTH} className={styles.laserCyanCore} />
    </svg>
  );
}
