import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { onlineBrand } from "@/i18n/dictionaries/online-brand-ar";
import { landing } from "@/i18n/dictionaries/online-landing-ar";
import { BrandSignature } from "./brand";

/** شريط ملاحة موحّد من 4 تبويبات فقط (معيار نادية Clarity 2027 — جوال + كمبيوتر). */
const UNIFIED_TABS: readonly (readonly [string, string, IconName])[] = [
  ["today", "اليوم", "spark"],
  ["workout", "التمرين", "flame"],
  ["plan", "خطتي", "check"],
  ["week", "تقدمي", "award"],
];

function OnlineStandaloneFooter() {
  return (
    <footer className="mo-parent-footer">
      <div className="mo-width mo-parent-footer-inner">
        <p>{onlineBrand.footerNote}</p>
        <div className="mo-parent-footer-links">
          <Link href="/privacy">{onlineBrand.privacy}</Link>
          <Link href="/terms">{onlineBrand.terms}</Link>
        </div>
      </div>
    </footer>
  );
}

function OnlineHeaderActions({
  screen,
  member,
  inTunnel,
}: {
  readonly screen: string;
  readonly member: boolean;
  readonly inTunnel: boolean;
}) {
  if (inTunnel) return null;
  const activeTab = screen === "scan" ? "week" : screen;
  return (
    <div className="mo-header-actions">
      {member && screen === "store" ? (
        <Link className="mo-primary" href="/online/today">
          {t.today}
        </Link>
      ) : member ? (
        <>
          <nav aria-label={t.brand}>
            {UNIFIED_TABS.map(([href, label]) => (
              <Link
                key={href}
                href={`/online/${href}`}
                aria-current={activeTab === href ? "page" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
          <Link
            className="mo-account-pill"
            href="/online/account"
            aria-current={screen === "account" ? "page" : undefined}
          >
            <Icon name="user" />
            <span>حسابي</span>
          </Link>
        </>
      ) : (
        <Link className="mo-link" href="/online/sign-in">
          {t.signIn}
        </Link>
      )}
    </div>
  );
}

function OnlineMobileBar({ screen }: { readonly screen: string }) {
  const activeTab = screen === "scan" ? "week" : screen;
  return (
    <nav className="mo-mobile-bar" aria-label={t.brand}>
      {UNIFIED_TABS.map(([href, label, icon]) => (
        <Link
          key={href}
          href={`/online/${href}`}
          aria-current={activeTab === href ? "page" : undefined}
        >
          <Icon name={icon} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

const TUNNEL_SCREENS = new Set(["survey", "activate", "payment"]);

function frameClassName(screen: string, showMobileBar: boolean): string {
  if (screen === "store") return "mo mo-landing";
  return showMobileBar ? "mo mo-has-bar" : "mo";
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
  const inTunnel = TUNNEL_SCREENS.has(screen);
  const showMobileBar = member && screen !== "store" && !inTunnel;
  const brandHref = member && !inTunnel ? "/online/today" : "/online";
  return (
    <div className={frameClassName(screen, showMobileBar)} data-gender={gender} lang="ar" dir="rtl">
      <header className="mo-header">
        <div className="mo-width mo-nav">
          <Link className="mo-brand" href={brandHref}>
            <BrandSignature />
          </Link>
          {screen === "store" && (
            <nav className="bs-nav" aria-label={t.offer}>
              <a href="#yalla-start-lab">{landing.tryDay}</a>
              <a href="#vision-coach">الكاميرا الذكية</a>
              <a href="#subscribe">{landing.price}</a>
            </nav>
          )}
          <OnlineHeaderActions screen={screen} member={member} inTunnel={inTunnel} />
        </div>
      </header>
      {preview && <div className="mo-preview">{t.preview}</div>}
      <main id="main-content" className="mo-width mo-main" tabIndex={-1}>
        {children}
      </main>
      {!inTunnel && <OnlineStandaloneFooter />}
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
