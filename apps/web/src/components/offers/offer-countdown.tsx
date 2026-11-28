"use client";

import {
  countdownParts,
  countdownUrgency,
  remainingMs,
  type CountdownParts,
  type CountdownUrgency,
} from "@masar/domain";
import { useEffect, useRef, useState } from "react";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { cx } from "@/lib/cx";
import { pageClock } from "./countdown-clock";
import type { OfferCountdownView } from "./offer-view";
import styles from "./offer-card.module.css";

export interface CountdownLabels {
  readonly remaining: string;
  readonly units: Readonly<Record<keyof CountdownParts, string>>;
  readonly endsToday: string;
  readonly endsTomorrow: string;
  readonly ended: string;
}

interface Tick {
  readonly parts: CountdownParts;
  readonly urgency: CountdownUrgency;
  readonly ended: boolean;
}

const UNITS = ["days", "hours", "minutes", "seconds"] as const;
const PAD = 2;

function tickAt(endsAtMs: number, nowMs: number): Tick {
  const endsAt = new Date(endsAtMs);
  const now = new Date(nowMs);
  const left = remainingMs(endsAt, now);
  return {
    parts: countdownParts(left),
    urgency: countdownUrgency(endsAt, now, CLUB_TIME_ZONE),
    ended: left === 0,
  };
}

function flagText(tick: Tick, labels: CountdownLabels): string | null {
  if (tick.ended) {
    return labels.ended;
  }
  if (tick.urgency === "none") {
    return null;
  }
  return tick.urgency === "today" ? labels.endsToday : labels.endsTomorrow;
}

/**
 * العدّاد التنازلي (القرار 117): الخادم يرسم المتبقي لحظة الطلب، والمتصفح يكمل كل ثانية بمؤقت الصفحة
 * الواحد. الأرقام بعرض موحّد ونص عادي (لا قلب ولا حركة)، و`aria-live="off"` فلا يُقرأ كل تغيّر؛ نص
 * النهاية الثابت تحته هو ما يقرؤه قارئ الشاشة. عند النهاية يُعلَّم العرض منتهيًا فيختفي زره.
 */
export function OfferCountdown({
  view,
  labels,
}: {
  readonly view: OfferCountdownView;
  readonly labels: CountdownLabels;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [tick, setTick] = useState<Tick>({
    parts: view.initial,
    urgency: view.urgency,
    ended: false,
  });
  useEffect(
    () =>
      pageClock().subscribe((nowMs) => {
        setTick(tickAt(view.endsAtMs, nowMs));
      }, view.renderedAtMs),
    [view.endsAtMs, view.renderedAtMs],
  );
  useEffect(() => {
    root.current?.closest("[data-offer]")?.toggleAttribute("data-ended", tick.ended);
  }, [tick.ended]);
  const flag = flagText(tick, labels);
  return (
    <div
      ref={root}
      className={cx(styles.countdown, tick.urgency !== "none" && styles.urgent)}
      data-urgency={tick.ended ? "ended" : tick.urgency}
      data-testid="offer-countdown"
    >
      {flag === null ? null : <p className={styles.flag}>{flag}</p>}
      <div className={styles.units} role="timer" aria-live="off" aria-label={labels.remaining}>
        {UNITS.map((unit) => (
          <span key={unit} className={styles.unit}>
            <span className={styles.value} data-unit={unit}>
              {String(tick.parts[unit]).padStart(PAD, "0")}
            </span>
            <span className={styles.unitLabel}>{labels.units[unit]}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
