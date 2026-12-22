"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon, type IconName } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { signOutMemberAction } from "@/server/account/actions";
import type { MemberOrderRow, MemberSnapshot } from "@/server/account/lookup";
import { LoginGate } from "./login-gate";
import { MemberReferralCard } from "./member-referral-card";
import { PrintReceiptButton } from "@/components/checkout/print-receipt-button";
import { MemberQrPass } from "./member-qr-pass";

const MAX_BAR_PCT = 100;
const MIN_BAR_PCT = 8;
const QUARTER_DAYS = 90;

function computeBarPct(days: number): number {
  return Math.min(
    MAX_BAR_PCT,
    Math.max(MIN_BAR_PCT, Math.round((days / QUARTER_DAYS) * MAX_BAR_PCT)),
  );
}
import { MemberWalletCard } from "./member-wallet-card";
import { PortalHeader } from "./portal-header";
import styles from "./member-portal.module.css";

type PortalTab = "overview" | "program" | "bookings" | "metrics" | "coach" | "settings";

const NAV_ITEMS: readonly { key: PortalTab; icon: IconName }[] = [
  { key: "overview", icon: "home" },
  { key: "program", icon: "dumbbell" },
  { key: "bookings", icon: "calendar" },
  { key: "metrics", icon: "chart" },
  { key: "coach", icon: "users" },
  { key: "settings", icon: "settings" },
];

type PortalCopy = Dictionary["memberPortal"];

interface MemberPortalProps {
  readonly locale: Locale;
  readonly copy: PortalCopy;
  readonly initialMember: MemberSnapshot | null;
  readonly demoPhone: string;
  readonly isProduction: boolean;
  readonly featuredPlanName: string;
  readonly membershipsHref: string;
  readonly aiHref: string;
  readonly whatsappHref: string;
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

function OverviewPanel({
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
  const planTitle = member.membership?.planName ?? featuredPlanName;
  const days = member.membership?.daysRemaining ?? 0;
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
              <div className={styles.datesRow} dir="ltr">
                <span>{member.membership.startsOn}</span>
                <span>→</span>
                <span>{member.membership.endsOn}</span>
              </div>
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
              expiresOn={member.membership.endsOn}
              isArabic={isArabic}
            />
          )}
        </div>
        <MemberWalletCard wallet={member.wallet} isArabic={isArabic} />
      </div>
      <QuickActions copy={copy} onSelectTab={onSelectTab} />
    </>
  );
}

function OrdersList({ orders }: { readonly orders: readonly MemberOrderRow[] }) {
  if (orders.length === 0) {
    return null;
  }
  return (
    <ul className={styles.orderList}>
      {orders.map((order) => (
        <li key={order.reference} className={styles.orderRow}>
          <span className={styles.orderRef} dir="ltr">
            {order.reference}
          </span>
          <span>{order.total}</span>
          <span dir="ltr">{order.date}</span>
        </li>
      ))}
    </ul>
  );
}

function DetailPanel({
  tab,
  copy,
  member,
  membershipsHref,
  aiHref,
  whatsappHref,
}: {
  readonly tab: Exclude<PortalTab, "overview">;
  readonly copy: PortalCopy;
  readonly member: MemberSnapshot;
  readonly membershipsHref: string;
  readonly aiHref: string;
  readonly whatsappHref: string;
}) {
  const leadByTab: Record<Exclude<PortalTab, "overview">, string> = {
    program: copy.sections.programLead,
    bookings: copy.sections.bookingsLead,
    metrics: copy.sections.metricsLead,
    coach: copy.sections.coachLead,
    settings: copy.sections.settingsLead,
  };
  return (
    <div className={styles.panel}>
      <h3 className={styles.panelTitle}>{copy.nav[tab]}</h3>
      <p className={styles.panelLead}>{leadByTab[tab]}</p>
      {tab === "bookings" ? (
        <>
          <OrdersList orders={member.orders} />
          <PrintReceiptButton label="طباعة / حفظ الفاتورة PDF" />
        </>
      ) : null}
      {tab === "settings" ? (
        <>
          <p className={styles.datesRow} dir="ltr">
            {member.maskedPhone}
          </p>
          <MemberReferralCard
            referenceCode={member.orders[0]?.reference ?? "MASAR"}
            targetPath="/ar/trial"
            title="ادعُ صديقك لتجربة مجانية واكسب رصيد محفظة"
            rewardNote="شارك كودك الخاص مع أصدقائك لحجز تذكرة تجربة مجانية وكسب رصيد مكافآت في محفظتك."
          />
        </>
      ) : null}
      <div className={styles.panelActions}>
        <a href={membershipsHref} className={buttonClass("primary")}>
          {copy.sections.upgradeCta}
          <Icon name="arrow" />
        </a>
        <a href={aiHref} className={buttonClass("outline")}>
          {copy.sections.aiCta}
        </a>
        <a href={whatsappHref} rel="noopener noreferrer" className={buttonClass("outline")}>
          {copy.sections.whatsappCoach}
        </a>
      </div>
    </div>
  );
}

function PortalNavDock({
  copy,
  tab,
  onSelect,
}: {
  readonly copy: PortalCopy;
  readonly tab: PortalTab;
  readonly onSelect: (next: PortalTab) => void;
}) {
  return (
    <nav className={styles.navDock} aria-label={copy.title}>
      {NAV_ITEMS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={cx(styles.navBtn, tab === item.key && styles.navActive)}
          aria-current={tab === item.key ? "page" : undefined}
          onClick={() => {
            onSelect(item.key);
          }}
        >
          <Icon name={item.icon} />
          <span>{copy.nav[item.key]}</span>
        </button>
      ))}
    </nav>
  );
}

/** بوابة حساب المشترك التفاعلية المربوطة ببيانات PostgreSQL الحقيقية. */
export function MemberPortal(props: MemberPortalProps) {
  const { copy } = props;
  const [member, setMember] = useState<MemberSnapshot | null>(props.initialMember);
  const [tab, setTab] = useState<PortalTab>("overview");

  if (member === null) {
    return (
      <LoginGate
        locale={props.locale}
        copy={copy}
        demoPhone={props.demoPhone}
        isProduction={props.isProduction}
        onSignedIn={setMember}
      />
    );
  }

  const displayName = member.customerName === "" ? copy.guestName : member.customerName;

  return (
    <div className={styles.shell}>
      <PortalHeader
        locale={props.locale}
        copy={copy}
        displayName={displayName}
        maskedPhone={member.maskedPhone}
        onLogout={() => {
          void signOutMemberAction();
          setMember(null);
        }}
      />
      <PortalNavDock copy={copy} tab={tab} onSelect={setTab} />
      <div className={styles.main}>
        {tab === "overview" ? (
          <OverviewPanel
            copy={copy}
            member={member}
            featuredPlanName={props.featuredPlanName}
            onSelectTab={setTab}
          />
        ) : (
          <DetailPanel
            tab={tab}
            copy={copy}
            member={member}
            membershipsHref={props.membershipsHref}
            aiHref={props.aiHref}
            whatsappHref={props.whatsappHref}
          />
        )}
      </div>
    </div>
  );
}
