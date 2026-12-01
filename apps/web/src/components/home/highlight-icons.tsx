import styles from "./highlights.module.css";

export type HighlightIconId = "equipment" | "coaches" | "facilities" | "classes" | "location";

function BarbellPlate({
  x,
  y,
  height,
  opacity,
  className,
}: {
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly opacity: number;
  readonly className?: string | undefined;
}) {
  return (
    <rect
      x={x}
      y={y}
      width="4.1"
      height={height}
      rx="1.6"
      fill="currentColor"
      fillOpacity={opacity}
      stroke="currentColor"
      strokeWidth="1.7"
      className={className}
    />
  );
}

function EquipmentIcon() {
  return (
    <svg className={styles.svg} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <g className={styles.barbellGroup}>
        <BarbellPlate x={6.4} y={13} height={14} opacity={0.22} className={styles.plateLeft} />
        <BarbellPlate x={10.5} y={10.5} height={19} opacity={0.34} />
        <BarbellPlate x={25.4} y={10.5} height={19} opacity={0.34} />
        <BarbellPlate x={29.5} y={13} height={14} opacity={0.22} className={styles.plateRight} />
        <path
          d="M3.5 20h3M14.7 20h10.6M33.5 20h3"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="20" cy="20" r="1.4" fill="currentColor" />
      </g>
    </svg>
  );
}

function CoachesIcon() {
  return (
    <svg className={styles.svg} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        d="M20 5.5 31 9.8v9.1c0 7.1-4.7 13.1-11 15.6-6.3-2.5-11-8.5-11-15.6V9.8L20 5.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
        className={styles.shieldBody}
      />
      <path
        d="M20 9.4 27.6 12.4v6.3c0 5.1-3.2 9.4-7.6 11.4-4.4-2-7.6-6.3-7.6-11.4v-6.3L20 9.4Z"
        stroke="currentColor"
        strokeOpacity="0.36"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path
        d="M15.2 20.1 18.6 23.5 25.4 16.4"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={styles.shieldCheck}
      />
    </svg>
  );
}

function FacilitiesIcon() {
  return (
    <svg className={styles.svg} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle
        cx="20"
        cy="20"
        r="13.5"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeOpacity="0.32"
        strokeWidth="1.25"
      />
      <path
        d="M10.5 16.2c2.1-1.9 4.2-1.9 6.3 0s4.2 1.9 6.4 0 4.2-1.9 6.3 0"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        className={styles.waveTop}
      />
      <path
        d="M9.5 21.4c2.3-1.9 4.6-1.9 7 0s4.7 1.9 7 0 4.7-1.9 7 0"
        stroke="currentColor"
        strokeOpacity="0.78"
        strokeWidth="1.85"
        strokeLinecap="round"
        className={styles.waveMid}
      />
      <path
        d="M11.5 26.4c1.9-1.6 3.8-1.6 5.7 0s3.8 1.6 5.6 0 3.8-1.6 5.7 0"
        stroke="currentColor"
        strokeOpacity="0.52"
        strokeWidth="1.7"
        strokeLinecap="round"
        className={styles.waveBot}
      />
    </svg>
  );
}

function SquadFlanks() {
  return (
    <g className={styles.squadSide}>
      <circle
        cx="10.8"
        cy="18.2"
        r="2.7"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M6.4 29.2c.5-3.2 2.4-5 4.8-5 1.3 0 2.5.4 3.4 1.2"
        stroke="currentColor"
        strokeOpacity="0.7"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <circle
        cx="29.2"
        cy="18.2"
        r="2.7"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M33.6 29.2c-.5-3.2-2.4-5-4.8-5-1.3 0-2.5.4-3.4 1.2"
        stroke="currentColor"
        strokeOpacity="0.7"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
    </g>
  );
}

function ClassesIcon() {
  return (
    <svg className={styles.svg} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path
        d="M11.5 11.2a11.5 11.5 0 0 1 17 0"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="2.5 3.5"
        className={styles.squadHalo}
      />
      <SquadFlanks />
      <g className={styles.squadLead}>
        <circle
          cx="20"
          cy="16"
          r="3.6"
          fill="currentColor"
          fillOpacity="0.34"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path
          d="M13.5 30.8c.8-4.4 3.4-6.9 6.5-6.9s5.7 2.5 6.5 6.9"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg className={styles.svg} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <ellipse
        cx="20"
        cy="32.2"
        rx="8.5"
        ry="2.6"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.35"
        className={styles.sonarRing}
      />
      <ellipse cx="20" cy="32.2" rx="3.4" ry="1.15" fill="currentColor" fillOpacity="0.45" />
      <g className={styles.pinBody}>
        <path
          d="M20 7.2c-5.4 0-9.6 4.1-9.6 9.4 0 6.5 7.4 12.9 9 14.2a1 1 0 0 0 1.2 0c1.6-1.3 9-7.7 9-14.2 0-5.3-4.2-9.4-9.6-9.4Z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="20" cy="16.4" r="3.4" fill="currentColor" fillOpacity="0.9" />
      </g>
    </svg>
  );
}

export function HighlightKineticIcon({ id }: { readonly id: HighlightIconId }) {
  if (id === "equipment") {
    return <EquipmentIcon />;
  }
  if (id === "coaches") {
    return <CoachesIcon />;
  }
  if (id === "facilities") {
    return <FacilitiesIcon />;
  }
  if (id === "classes") {
    return <ClassesIcon />;
  }
  return <LocationIcon />;
}
