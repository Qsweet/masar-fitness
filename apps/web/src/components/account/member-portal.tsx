"use client";

import { useState, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon, type IconName } from "@/components/ui/icon";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { signOutMemberAction } from "@/server/account/actions";
import type { MemberOrderRow, MemberSnapshot } from "@/server/account/lookup";
import { LoginGate } from "./login-gate";
import { PrintReceiptButton } from "@/components/checkout/print-receipt-button";
import { OverviewPanel, type PortalCopy, type PortalTab } from "./member-portal-overview";
import { PortalHeader } from "./portal-header";
import styles from "./member-portal.module.css";

const NAV_ITEMS: readonly { key: PortalTab; icon: IconName }[] = [
  { key: "overview", icon: "home" },
  { key: "program", icon: "dumbbell" },
  { key: "bookings", icon: "calendar" },
  { key: "metrics", icon: "chart" },
  { key: "coach", icon: "users" },
  { key: "settings", icon: "settings" },
];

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
  readonly showOnline: boolean;
  /** جلسات خدماته ومواعيدها، يرسمها الخادم لصاحب الجلسة (القرار 181)؛ null بلا خدمة. */
  readonly services: ReactNode;
  /** صفحة الدفع التي جاء منها ليدخل (القرار 219)، أو null فيبقى في حسابه. */
  readonly returnTo: string | null;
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
          <PrintReceiptButton label="طباعة / حفظ الفاتورة PDF" className={buttonClass("outline")} />
        </>
      ) : null}
      {tab === "settings" ? (
        <p className={styles.datesRow} dir="ltr">
          {member.maskedPhone}
        </p>
      ) : null}
      <div className={styles.panelActions}>
        <a href={membershipsHref} className={buttonClass("primary")}>
          {copy.sections.upgradeCta}
          <Icon name="arrow" />
        </a>
        <a href={aiHref} className={buttonClass("outline")}>
          {copy.sections.aiCta}
        </a>
        <a href={whatsappHref} rel="noopener noreferrer" className={buttonClass("whatsapp")}>
          <Icon name="whatsapp" />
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
        onSignedIn={(snapshot) => {
          if (props.returnTo === null) {
            setMember(snapshot);
          } else {
            window.location.assign(props.returnTo);
          }
        }}
      />
    );
  }

  const displayName = member.customerName === "" ? copy.guestName : member.customerName;

  return (
    <div className={styles.shell}>
      <PortalHeader
        locale={props.locale}
        copy={copy}
        showOnline={props.showOnline}
        displayName={displayName}
        maskedPhone={member.maskedPhone}
        onLogout={() => {
          void signOutMemberAction();
          setMember(null);
        }}
      />
      <PortalNavDock copy={copy} tab={tab} onSelect={setTab} />
      <div className={styles.main}>
        {tab === "overview" || tab === "bookings" ? props.services : null}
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
