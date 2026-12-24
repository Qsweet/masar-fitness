"use client";

import type { OnlineGender } from "@masar/domain";
import { useEffect, useState } from "react";
import type { MemberPerkSpotlight } from "@/server/online/member-perks";
import { ClubLink } from "./club-link";
import styles from "./perk-spotlight-modal.module.css";

const STORAGE_KEY = "ys_perk_modal_seen_v1";
const COOLDOWN_DAYS = 7;
const MS_PER_DAY = 86_400_000;
const SHOW_DELAY_MS = 1800;
const STREAK_MILESTONE_ONE = 3;
const STREAK_MILESTONE_TWO = 7;

interface SeenRecord {
  readonly milestone: string;
  readonly ts: number;
}

function resolveMilestoneKey(completedSessions: number, streakDays: number): string | null {
  if (streakDays >= STREAK_MILESTONE_TWO) return "streak_7";
  if (streakDays >= STREAK_MILESTONE_ONE) return "streak_3";
  if (completedSessions >= 1) return "first_workout";
  return null;
}

function shouldShowModal(milestone: string): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return true;
    const prev = JSON.parse(raw) as Partial<SeenRecord>;
    if (prev.milestone === milestone) return false;
    if (typeof prev.ts === "number" && Date.now() - prev.ts < COOLDOWN_DAYS * MS_PER_DAY) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function markSeen(milestone: string): void {
  try {
    const record: SeenRecord = { milestone, ts: Date.now() };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // تجاهل أخطاء التصفح الخاص
  }
}

/**
 * نافذة هدايا وخصومات متجر الشركاء الذكية بعد الاشتراك:
 * تظهر بتوقيت مدروس (هدية ترحيب / بعد أول تمرين / سلسلة 3 أو 7 أيام) وبحد أقصى مرة كل 7 أيام،
 * وتعرض عروضًا مخصّصة للنساء أو للرجال من قاعدة بيانات متجر الشركاء الحية.
 */
function PerkModalContent({
  gender,
  isReward,
  perks,
  onClose,
}: {
  readonly gender: OnlineGender;
  readonly isReward: boolean;
  readonly perks: readonly MemberPerkSpotlight[];
  readonly onClose: () => void;
}) {
  const isF = gender === "female";
  return (
    <div className={styles.modal} data-gender={gender}>
      <div className={styles.topRow}>
        <span className={styles.badge}>
          {isReward
            ? isF
              ? "مكافأة التزامكِ في يلا ستارت"
              : "مكافأة التزامك في يلا ستارت"
            : isF
              ? "هدية انضمامكِ · خصومات للنساء"
              : "هدية انضمامك · خصومات للرجال"}
        </span>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="إغلاق">
          ✕
        </button>
      </div>
      <h2 id="perk-modal-title" className={styles.title}>
        {isF
          ? "اشتراككِ فتح لكِ خصومات حصرية في متجر الشركاء"
          : "اشتراكك فتح لك خصومات حصرية في متجر الشركاء"}
      </h2>
      <p className={styles.sub}>
        {isF
          ? "اخترنا لكِ أبرز عروض الوجبات الصحية والملابس النسائية والقهوة المختصة:"
          : "اخترنا لك أبرز عروض المكملات والوجبات عالية البروتين والملابس الرياضية:"}
      </p>
      <ul className={styles.list}>
        {perks.map((perk) => (
          <li key={perk.id} className={styles.item}>
            <div>
              <strong>{perk.partnerName}</strong>
              <span>{perk.title}</span>
            </div>
            <span className={styles.benefit}>{perk.benefitLabel}</span>
          </li>
        ))}
      </ul>
      <div className={styles.actions}>
        <ClubLink path="/store" className={styles.primaryBtn} onClick={onClose}>
          {isF ? "استفيدي من خصومات المتجر الآن ←" : "استفد من خصومات المتجر الآن ←"}
        </ClubLink>
        <button type="button" className={styles.laterBtn} onClick={onClose}>
          لاحقاً
        </button>
      </div>
    </div>
  );
}

export function PerkSpotlightModal({
  gender,
  perks,
  completedSessions,
  streakDays,
}: {
  readonly gender: OnlineGender;
  readonly perks: readonly MemberPerkSpotlight[];
  readonly completedSessions: number;
  readonly streakDays: number;
}) {
  const [open, setOpen] = useState(false);
  const milestone = resolveMilestoneKey(completedSessions, streakDays);

  useEffect(() => {
    if (milestone === null || perks.length === 0 || !shouldShowModal(milestone)) return;
    const timer = window.setTimeout(() => {
      setOpen(true);
    }, SHOW_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [milestone, perks.length]);

  useEffect(() => {
    if (!open || milestone === null) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        markSeen(milestone);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [open, milestone]);

  if (!open || milestone === null || perks.length === 0) return null;
  const close = () => {
    markSeen(milestone);
    setOpen(false);
  };
  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="perk-modal-title"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) close();
      }}
    >
      <PerkModalContent gender={gender} isReward perks={perks} onClose={close} />
    </div>
  );
}
