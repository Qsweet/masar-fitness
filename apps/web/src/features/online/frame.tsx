import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { onlineBrand } from "@/i18n/dictionaries/online-brand-ar";
import { landing } from "@/i18n/dictionaries/online-landing-ar";
import { BrandSignature } from "./brand";

const tabs = [
  ["today", "اليوم"],
  ["workout", "التمرين"],
  ["scan", "محلل الأداء"],
  ["plan", "خطتي والمدرب"],
  ["week", "تقدمي"],
  ["account", "حسابي"],
] as const;

function OnlineParentFooter() {
  return (
    <footer className="mo-parent-footer">
      <div className="mo-width mo-parent-footer-inner">
        <p>{onlineBrand.footerNote}</p>
        <div className="mo-parent-footer-links">
          <Link href="/">{onlineBrand.backToMasar}</Link>
          <Link href="/memberships">{onlineBrand.clubMemberships}</Link>
        </div>
      </div>
    </footer>
  );
}

function OnlineHeaderActions({
  screen,
  member,
}: {
  readonly screen: string;
  readonly member: boolean;
}) {
  return (
    <div className="mo-header-actions">
      {member && screen === "store" ? (
        <Link className="mo-link" href="/online/today">
          {t.today}
        </Link>
      ) : member ? (
        <nav aria-label={t.brand}>
          {tabs.map(([href, label]) => (
            <Link
              key={href}
              href={`/online/${href}`}
              aria-current={screen === href ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
      ) : (
        <Link className="mo-link" href="/online/sign-in">
          {t.signIn}
        </Link>
      )}
      <Link className="mo-masar-back" href="/">
        {onlineBrand.backToMasar}
      </Link>
    </div>
  );
}

const mobileTabs: readonly (readonly [string, string, IconName])[] = [
  ["today", "اليوم", "spark"],
  ["workout", "التمرين", "flame"],
  ["plan", "خطتي", "check"],
  ["week", "تقدمي", "award"],
  ["account", "حسابي", "user"],
];

function OnlineMobileBar({ screen }: { readonly screen: string }) {
  return (
    <nav className="mo-mobile-bar" aria-label={t.brand}>
      {mobileTabs.map(([href, label, icon]) => (
        <Link
          key={href}
          href={`/online/${href}`}
          aria-current={screen === href ? "page" : undefined}
        >
          <Icon name={icon} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function OnlineFrame({
  children,
  preview,
  screen,
  member,
  gender = "male",
}: {
  children: ReactNode;
  preview: boolean;
  screen: string;
  member: boolean;
  gender?: OnlineGender;
}) {
  const showMobileBar = member && screen !== "store" && screen !== "survey";
  return (
    <div
      className={screen === "store" ? "mo mo-landing" : showMobileBar ? "mo mo-has-bar" : "mo"}
      data-gender={gender}
      lang="ar"
      dir="rtl"
    >
      <header className="mo-header">
        <div className="mo-width mo-nav">
          <Link className="mo-brand" href="/online">
            <BrandSignature />
          </Link>
          {screen === "store" && (
            <nav className="bs-nav" aria-label={t.offer}>
              <a href="#yalla-start-lab">{landing.tryDay}</a>
              <a href="#journey">{landing.journey}</a>
              <a href="#subscribe">{landing.price}</a>
            </nav>
          )}
          <OnlineHeaderActions screen={screen} member={member} />
        </div>
      </header>
      {preview && <div className="mo-preview">{t.preview}</div>}
      <main id="main-content" className="mo-width mo-main" tabIndex={-1}>
        {children}
      </main>
      <OnlineParentFooter />
      {showMobileBar && <OnlineMobileBar screen={screen} />}
    </div>
  );
}

const notices = {
  unavailable: t.unavailable,
  conflict: t.conflict,
  saved: t.saved,
  failed: t.failed,
  sent: t.linkSent,
  expired: t.linkExpired,
} as const;

export function Notice({ value }: { value: string | undefined }) {
  const text = Object.entries(notices).find(([key]) => key === value)?.[1];
  return text ? (
    <p className="mo-notice" role="status">
      {text}
    </p>
  ) : null;
}

export function Card({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <section className="mo-card">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

const MINOR_UNITS_PER_RIYAL = 100;

export function moneyLabel(minor: number, currency: string) {
  return new Intl.NumberFormat("ar-SA", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(minor / MINOR_UNITS_PER_RIYAL);
}
