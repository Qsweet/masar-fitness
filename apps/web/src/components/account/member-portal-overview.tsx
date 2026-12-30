"use client";

import { Icon, type IconName } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { MemberMembershipSnapshot, MemberSnapshot } from "@/server/account/lookup";
import { MemberQrPass } from "./member-qr-pass";
import { MemberWalletCard } from "./member-wallet-card";
import styles from "./member-portal.module.css";

// لوحة «نظرة عامة» من بوابة المشترك: نُقلت من member-portal.tsx كما هي ليبقى الملف ضمن حد 300 سطر.

export type PortalTab = "overview" | "program" | "bookings" | "metrics" | "coach" | "settings";

export type PortalCopy = Dictionary["memberPortal"];

const MAX_BAR_PCT = 100;
const MIN_BAR_PCT = 8;
const QUARTER_DAYS = 90;

function computeBarPct(days: number): number {
  return Math.min(
    MAX_BAR_PCT,
    Math.max(MIN_BAR_PCT, Math.round((days / QUARTER_DAYS) * MAX_BAR_PCT)),
  );
}

function QuickActions({
  copy,
  onSelectTab,
}: {
  readonly copy: PortalCopy;
  readonly onSelectTab: (tab: PortalTab) => void;
}) {
  const tiles: readonly { icon: IconName; title: string; sub: string; target: PortalTab }[] = [
    {
      icon: "dumbbell",
      title: copy.quickActions.program,
      sub: copy.quickActions.programSub,
      target: "program",
    },
    {
      icon: "calendar",
      title: copy.quickActions.bookCoach,
      sub: copy.quickActions.bookCoachSub,
      target: "bookings",
    },
    {
      icon: "chart",
      title: copy.quickActions.progress,
      sub: copy.quickActions.progressSub,
      target: "metrics",
    },
  ];
  return (
    <div className={styles.quickGrid}>
      {tiles.map((tile) => (
        <button
          key={tile.target}
          type="button"
          className={styles.quickCard}
          onClick={() => {
            onSelectTab(tile.target);
          }}
        >
          <span className={styles.quickIconWell} aria-hidden="true">
            <Icon name={tile.icon} />
          </span>
          <div className={styles.quickCopy}>
            <span className={styles.quickTitle}>{tile.title}</span>
            <span className={styles.quickSub}>{tile.sub}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

/** التاريخ معزول الاتجاه (U+2066…U+2069): شرطاته تنقلب داخل نص عربي. */
function dayLine(template: string, date: string): string {
  return fill(template, { date: `\u2066${date}\u2069` });
}

/** بداية الاشتراك وآخر يوم داخل فيه، وسطر لمن له اشتراك مدفوع لم يبدأ. */
function MembershipDates({
  copy,
  membership,
}: {
  readonly copy: PortalCopy;
  readonly membership: MemberMembershipSnapshot;
}) {
  return (
    <>
      <div className={styles.datesRow}>
        <span>{dayLine(copy.firstDay, membership.startsOn)}</span>
        <span>{dayLine(copy.lastDay, membership.lastDay)}</span>
      </div>
      {membership.hasPending ? (
        <p className={styles.datesRow} role="note">
          {copy.pendingMembership}
        </p>
      ) : null}
    </>
  );
}

/** اشتراك الموقع أولًا، ثم اشتراك أكده نادارو (القرار 219) بلا رمز دخول، وإلا الباقة المقترحة. */
function shownPlan(copy: PortalCopy, member: MemberSnapshot, featured: string) {
  const { membership, club } = member;
  if (membership !== null) {
    return { planTitle: membership.planName, days: membership.daysRemaining, clubDay: null };
  }
  return club === null
    ? { planTitle: featured, days: 0, clubDay: null }
    : { planTitle: copy.clubMembership, days: club.daysRemaining, clubDay: club.lastDay };
}

export function OverviewPanel({
  copy,
  member,
  featuredPlanName,
  onSelectTab,
}: {
  readonly copy: PortalCopy;
  readonly member: MemberSnapshot;
  readonly featuredPlanName: string;
  readonly onSelectTab: (tab: PortalTab) => void;
}) {
  const { planTitle, days, clubDay } = shownPlan(copy, member, featuredPlanName);
  const passCode = member.orders[0]?.reference ?? "MASAR-MEMBER";
  const isArabic = /[\u0600-\u06FF]/u.test(copy.currentMembership);
  return (
    <>
      <div className={styles.bentoHero}>
        <div className={styles.membershipCard}>
          <div className={styles.membershipHead}>
            <div>
              <p className={styles.membershipLabel}>{copy.currentMembership}</p>
              <h3 className={styles.membershipName}>{planTitle}</h3>
            </div>
            <span className={styles.daysBadge}>
              <i className={styles.liveDot} aria-hidden="true" />
              {fill(copy.daysRemaining, { days: String(days) })}
            </span>
          </div>
          <div className={styles.progressBlock}>
            {member.membership === null ? null : (
              <MembershipDates copy={copy} membership={member.membership} />
            )}
            {clubDay === null ? null : (
              <p className={styles.datesRow}>{dayLine(copy.lastDay, clubDay)}</p>
            )}
            <div className={styles.progressTrack} aria-hidden="true">
              <div
                className={styles.progressFill}
                style={{ width: `${String(computeBarPct(days))}%` }}
              />
            </div>
          </div>
          {member.membership === null ? null : (
            <MemberQrPass
              code={`MASAR:${passCode}`}
              memberName={member.customerName}
              note={dayLine(copy.lastDay, member.membership.lastDay)}
              isArabic={isArabic}
            />
          )}
        </div>
        {member.wallet.topupOpen || member.wallet.entries.length > 0 ? (
          <MemberWalletCard wallet={member.wallet} isArabic={isArabic} />
        ) : null}
      </div>
      <QuickActions copy={copy} onSelectTab={onSelectTab} />
    </>
  );
}
