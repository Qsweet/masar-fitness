"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import styles from "./bento-today-dashboard.module.css";

const MS_PER_SEC = 1000;
const SEC_PER_MIN = 60;
const MIN_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const PAD_LEN = 2;

interface CountdownParts {
  readonly expired: boolean;
  readonly days: string;
  readonly hours: string;
  readonly minutes: string;
  readonly seconds: string;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(PAD_LEN, "0");
}

function computeParts(targetMs: number, nowMs: number): CountdownParts {
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { expired: true, days: "00", hours: "00", minutes: "00", seconds: "00" };
  }
  const totalSec = Math.floor(diffMs / MS_PER_SEC);
  const secPerDay = SEC_PER_MIN * MIN_PER_HOUR * HOURS_PER_DAY;
  const secPerHour = SEC_PER_MIN * MIN_PER_HOUR;
  const days = Math.floor(totalSec / secPerDay);
  const hours = Math.floor((totalSec % secPerDay) / secPerHour);
  const minutes = Math.floor((totalSec % secPerHour) / SEC_PER_MIN);
  const seconds = totalSec % SEC_PER_MIN;
  return {
    expired: false,
    days: pad2(days),
    hours: pad2(hours),
    minutes: pad2(minutes),
    seconds: pad2(seconds),
  };
}

function countdownHeading(validTarget: boolean, isExpired: boolean): string {
  if (!validTarget) return "عضويتك في يلا ستارت نشطة ✓";
  return isExpired ? "انتهت مدة اشتراكك" : "اشتراكك ينتهي خلال";
}

function TimerBoxes({ parts }: { readonly parts: CountdownParts | null }) {
  const cells = [
    { val: parts?.seconds ?? "--", label: "ثانية" },
    { val: parts?.minutes ?? "--", label: "دقيقة" },
    { val: parts?.hours ?? "--", label: "ساعة" },
    { val: parts?.days ?? "--", label: "أيام" },
  ] as const;
  return (
    <div className={styles.timerBoxes} dir="rtl">
      {cells.map((cell) => (
        <div key={cell.label} className={styles.timerUnit}>
          <strong>{cell.val}</strong>
          <span>{cell.label}</span>
        </div>
      ))}
    </div>
  );
}

const FULL_PERCENT = 100;
function TermSummary({
  plan,
  day,
  total,
}: {
  readonly plan: string;
  readonly day: number;
  readonly total: number;
}) {
  const pct = Math.round((day / total) * FULL_PERCENT);
  return (
    <div className={styles.term}>
      <strong>الاشتراك الحالي</strong>
      <span>{plan}</span>
      <div className={styles.termRing}>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="17" pathLength="100" strokeDasharray={String(pct) + " 100"} />
        </svg>
        <b dir="ltr">
          {pct}%<span>من البرنامج</span>
        </b>
      </div>
      <small>
        اليوم {day} من {total}
      </small>
      <progress value={day} max={total} aria-label="مدة البرنامج" />
    </div>
  );
}
export function BentoCountdownBar({
  plan,
  day,
  total,
  isF,
  expiresAtIso,
  renewHref,
  labels,
}: {
  readonly plan: string;
  readonly day: number;
  readonly total: number;
  readonly isF: boolean;
  readonly expiresAtIso: string | null;
  readonly renewHref: string;
  /** من الخادم: القاموس لا يدخل حزمة المتصفح. */
  readonly labels: { readonly renew: string; readonly renewAgain: string };
}) {
  const targetMs = expiresAtIso ? Date.parse(expiresAtIso) : Number.NaN;
  const validTarget = Number.isFinite(targetMs);
  const [parts, setParts] = useState<CountdownParts | null>(null);

  useEffect(() => {
    if (!validTarget) return;
    let timer: number | undefined;
    const tick = () => {
      const next = computeParts(targetMs, Date.now());
      setParts(next);
      if (next.expired && timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };
    timer = window.setInterval(tick, MS_PER_SEC);
    tick();
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [targetMs, validTarget]);

  const isExpired = parts?.expired === true;
  return (
    <div className={styles.topUtilityBar} data-athlete={isF ? "female" : "male"}>
      <TermSummary plan={plan} day={day} total={total} />
      <div className={styles.countdownCapsule} role="region" aria-label="حالة الاشتراك">
        <span className={styles.countdownLabel}>{countdownHeading(validTarget, isExpired)}</span>
        {validTarget && !isExpired && <TimerBoxes parts={parts} />}
        <Link href={renewHref} className={styles.renewBtn}>
          <span>{isExpired ? labels.renewAgain : labels.renew}</span>
        </Link>
      </div>
      <div className={styles.utilityIcons}>
        <Link href="#member-coach" className={styles.iconCircle} aria-label="رسائل المختص">
          <Icon name="chat" />
        </Link>
        <Link href="/online/account" className={styles.iconCircle} aria-label="إعدادات الحساب">
          <Icon name="settings" />
        </Link>
      </div>
    </div>
  );
}
