import { Icon, type IconName } from "@/components/ui/icon";
import styles from "./facility-list.module.css";

function WeightsGlyph() {
  return (
    <svg className={styles.svg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <g className={styles.barbellGroup}>
        <rect
          x="5.5"
          y="11.5"
          width="3.6"
          height="13"
          rx="1.4"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.6"
          className={styles.plateLeft}
        />
        <rect
          x="9.3"
          y="9.2"
          width="3.8"
          height="17.6"
          rx="1.4"
          fill="currentColor"
          fillOpacity="0.34"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <rect
          x="22.9"
          y="9.2"
          width="3.8"
          height="17.6"
          rx="1.4"
          fill="currentColor"
          fillOpacity="0.34"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <rect
          x="26.9"
          y="11.5"
          width="3.6"
          height="13"
          rx="1.4"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.6"
          className={styles.plateRight}
        />
        <path
          d="M3 18h2.5M13.1 18h9.8M30.5 18H33"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

function FunctionalGlyph() {
  return (
    <svg className={styles.svg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle
        cx="18"
        cy="18"
        r="12.5"
        fill="currentColor"
        fillOpacity="0.08"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1.2"
        strokeDasharray="3 3"
        className={styles.orbitRing}
      />
      <g className={styles.functionalCore}>
        <path
          d="M19.4 7.8 11.8 19.1h5.8l-1 9.1 7.6-11.3h-5.8l1-9.1Z"
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

function AquaGlyph() {
  return (
    <svg className={styles.svg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle
        cx="18"
        cy="18"
        r="12"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="1.2"
      />
      <path
        d="M9.5 14.4c1.9-1.7 3.8-1.7 5.7 0s3.8 1.7 5.6 0 3.8-1.7 5.7 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        className={styles.waveTop}
      />
      <path
        d="M8.6 19.1c2.1-1.7 4.2-1.7 6.3 0s4.1 1.7 6.2 0 4.2-1.7 6.3 0"
        stroke="currentColor"
        strokeOpacity="0.76"
        strokeWidth="1.75"
        strokeLinecap="round"
        className={styles.waveMid}
      />
      <path
        d="M10.4 23.6c1.7-1.4 3.4-1.4 5.1 0s3.4 1.4 5 0 3.4-1.4 5.1 0"
        stroke="currentColor"
        strokeOpacity="0.5"
        strokeWidth="1.6"
        strokeLinecap="round"
        className={styles.waveBot}
      />
    </svg>
  );
}

function ThermalGlyph() {
  return (
    <svg className={styles.svg} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path
        d="M18 6.8c3.6 3.8 7.5 7.9 7.5 13.1a7.5 7.5 0 0 1-15 0c0-2.6 1.1-5.1 2.7-7.4.3 1.7 1.3 2.9 2.5 3.3-.6-3.1.2-6.3 2.3-9Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        className={styles.flameOuter}
      />
      <path
        d="M18 15.8c1.6 1.7 3.2 3.5 3.2 5.7a3.2 3.2 0 0 1-6.4 0c0-2.2 1.6-4 3.2-5.7Z"
        fill="currentColor"
        fillOpacity="0.55"
        className={styles.flameInner}
      />
      <path
        d="M11 29.4h14"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FacilityKineticIcon({ name }: { readonly name: IconName }) {
  if (name === "dumbbell") {
    return <WeightsGlyph />;
  }
  if (name === "users") {
    return <FunctionalGlyph />;
  }
  if (name === "waves") {
    return <AquaGlyph />;
  }
  if (name === "flame") {
    return <ThermalGlyph />;
  }
  return <Icon name={name} />;
}
