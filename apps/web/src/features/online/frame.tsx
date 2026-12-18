import type { OnlineGender } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { onlineBrand } from "@/i18n/dictionaries/online-brand-ar";
import { BrandSignature } from "./brand";

const SIDEBAR_TABS: readonly (readonly [string, string, IconName])[] = [
  ["today", "الرئيسية", "home"],
  ["workout", "برنامج اليوم", "flame"],
  ["plan", "برنامجي", "check"],
  ["scan", "محلل الأداء 3D", "spark"],
  ["week", "تقاريري وقياساتي", "award"],
  ["account", "فواتيري والإعدادات", "user"],
];

const MOBILE_TABS: readonly (readonly [string, string, IconName])[] = [
  ["today", "الرئيسية", "home"],
  ["workout", "التمرين", "flame"],
  ["scan", "محلل 3D", "spark"],
  ["plan", "برنامجي", "check"],
  ["week", "تقدمي", "award"],
];

const TUNNEL_SCREENS = new Set(["survey", "activate", "payment"]);

function frameClassName(screen: string, showShell: boolean): string {
  if (screen === "store") return "mo mo-landing";
  return showShell ? "mo mo-has-bar mo-has-sidebar" : "mo";
}

function OnlineStandaloneFooter() {
  const bnpl = bnplAvailability(process.env);
  return (
    <footer className="mo-parent-footer" aria-label="تذييل يلا ستارت">
      <div className="mo-width mo-footer-grid">
        <div className="mo-footer-col">
          <Link className="mo-brand" href="/online">
            <BrandSignature />
          </Link>
          <p className="mo-footer-desc">{onlineBrand.footerNote}</p>
        </div>
        <div className="mo-footer-col">
          <strong>روابط سريعة</strong>
          <nav aria-label="روابط سريعة">
            <Link href="/online">الرئيسية</Link>
            <Link href="/online#goals">الأهداف والبرامج</Link>
            <Link href="/online#subscribe">الاشتراكات</Link>
            <Link href="/online/sign-in">دخول المشترك</Link>
            <Link href="/ar/trial">تجربة يوم مجاني في النادي</Link>
          </nav>
        </div>
        <div className="mo-footer-col">
          <strong>السياسات والامتثال</strong>
          <nav aria-label="السياسات القانونية">
            <Link href="/ar/privacy">{onlineBrand.privacy}</Link>
            <Link href="/ar/terms">{onlineBrand.terms}</Link>
            <Link href="/ar/returns">سياسة الاستبدال والاسترجاع</Link>
            <Link href="/ar/location">الموقع والتواصل والدعم</Link>
          </nav>
        </div>
      </div>
      <div className="mo-width mo-footer-trust">
        <div className="mo-trust-pills" aria-label="وسائل الدفع السعودية المعتمدة">
          <span>مدى mada</span>
          <span>Apple Pay</span>
          <span>Visa / Mastercard</span>
          {bnpl.tabby && <span>Tabby تابي</span>}
          {bnpl.tamara && <span>Tamara تمارا</span>}
          <span>🔒 تشفير SSL 256-bit</span>
        </div>
        <p className="mo-footer-legal">
          منصة سعودية متوافقة مع نظام التجارة الإلكترونية ولوائح حماية البيانات الشخصية (PDPL) · © {new Date().getFullYear()} يلا ستارت
        </p>
      </div>
    </footer>
  );
}

function MemberSidebar({ screen, gender }: { readonly screen: string; readonly gender: OnlineGender }) {
  return (
    <aside className="mo-sidebar" aria-label="قائمة يلا ستارت">
      <Link className="mo-brand mo-sidebar-brand" href="/online">
        <BrandSignature />
      </Link>
      <nav className="mo-sidebar-nav" aria-label={t.brand}>
        {SIDEBAR_TABS.map(([href, label, icon]) => (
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
      <div className="mo-sidebar-promo">
        <strong>
          طوّر نتائجك <em>باشتراك أطول</em>
        </strong>
        <ul>
          <li>✓ نتائج أكثر استدامة</li>
          <li>✓ متابعة مستمرة مع مدربك</li>
          <li>✓ خطط متطورة مخصّصة</li>
        </ul>
        <Link href={`/online?gender=${gender}#subscribe`} className="mo-sidebar-promo-btn">
          ترقية الاشتراك ←
        </Link>
      </div>
    </aside>
  );
}

function PublicHeader({ screen, member, inTunnel }: { readonly screen: string; readonly member: boolean; readonly inTunnel: boolean }) {
  return (
    <header className="mo-header">
      <div className="mo-width mo-nav">
        <Link className="mo-brand" href="/online">
          <BrandSignature />
        </Link>
        {screen === "store" && (
          <nav className="bs-nav" aria-label={t.offer}>
            <a href="#top">الرئيسية</a>
            <a href="#goals">الأهداف</a>
            <a href="#features">المزايا</a>
            <a href="#workouts">التمارين</a>
            <a href="#subscribe">الاشتراكات</a>
            <a href="#bs-faq-title">الأسئلة الشائعة</a>
          </nav>
        )}
        {!inTunnel && (
          <div className="mo-header-actions">
            {member ? (
              <Link className="mo-primary" href="/online/today">{t.today}</Link>
            ) : (
              <>
                <Link className="mo-link" href="/online/sign-in">{t.signIn}</Link>
                {screen === "store" && (
                  <a className="mo-primary" href="#subscribe">ابدأ رحلتك ←</a>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

function OnlineMobileBar({ screen }: { readonly screen: string }) {
  const activeTab = screen === "account" ? "week" : screen;
  return (
    <nav className="mo-mobile-bar" aria-label={t.brand}>
      {MOBILE_TABS.map(([href, label, icon]) => (
        <Link key={href} href={`/online/${href}`} aria-current={activeTab === href ? "page" : undefined}>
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
  const inTunnel = TUNNEL_SCREENS.has(screen);
  const showMemberShell = member && screen !== "store" && !inTunnel;

  return (
    <div className={frameClassName(screen, showMemberShell)} data-gender={gender} lang="ar" dir="rtl">
      {!showMemberShell && <PublicHeader screen={screen} member={member} inTunnel={inTunnel} />}
      {preview && <div className="mo-preview">{t.preview}</div>}
      {showMemberShell ? (
        <div className="mo-app-shell">
          <MemberSidebar screen={screen} gender={gender} />
          <div className="mo-app-content">
            <header className="mo-mobile-head">
              <Link className="mo-brand" href="/online"><BrandSignature /></Link>
              <div className="mo-mobile-head-actions">
                <Link className="mo-mobile-icon-btn" href="/online/scan" aria-label="محلل الأداء 3D">
                  <Icon name="spark" />
                </Link>
                <Link className="mo-mobile-icon-btn" href="/online/account" aria-label="حسابي والإعدادات">
                  <Icon name="user" />
                </Link>
              </div>
            </header>
            <main id="main-content" className="mo-app-main" tabIndex={-1}>{children}</main>
          </div>
        </div>
      ) : (
        <main id="main-content" className="mo-width mo-main" tabIndex={-1}>{children}</main>
      )}
      {!inTunnel && !showMemberShell && <OnlineStandaloneFooter />}
      {showMemberShell && <OnlineMobileBar screen={screen} />}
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
  return text ? <p className="mo-notice" role="status">{text}</p> : null;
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
