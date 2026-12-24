import type { OnlineGender } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { freezeText } from "@/i18n/dictionaries/online-freeze-ar";
import { onlineBrand } from "@/i18n/dictionaries/online-brand-ar";
import { BrandSignature } from "./brand";
import { ClubLink } from "./club-link";

const SIDEBAR_TABS: readonly (readonly [string, string, IconName])[] = [
  ["today", "الرئيسية", "home"],
  ["workout", "برنامج اليوم", "dumbbell"],
  ["plan", "التغذية والمدرب", "bowl"],
  ["scan", "محلل الأداء 3D", "spark"],
  ["week", "تقاريري وقياساتي", "chart"],
  ["account", "فواتيري والإعدادات", "cog"],
];

const TODAY_TABS: readonly (readonly [string, string, IconName])[] = [
  ["today", "الرئيسية", "home"],
  ["week#measurements", "قياساتي", "tape"],
  ["plan", "برنامجي", "calendar"],
  ["account#invoice", "فواتيري", "receipt"],
  ["week", "تقاريري", "bars"],
  ["account", "الإعدادات", "cog"],
];

const MOBILE_TABS: readonly (readonly [string, string, IconName])[] = [
  ["today", "الرئيسية", "home"],
  ["workout", "التمرين", "dumbbell"],
  ["scan", "محلل 3D", "spark"],
  ["plan", "برنامجي", "calendar"],
  ["week", "تقاريري", "chart"],
  ["account", "حسابي", "cog"],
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
            <ClubLink path="/trial">تجربة يوم مجاني في النادي</ClubLink>
          </nav>
        </div>
        <div className="mo-footer-col">
          <strong>السياسات والامتثال</strong>
          <nav aria-label="السياسات القانونية">
            <ClubLink path="/privacy">{onlineBrand.privacy}</ClubLink>
            <ClubLink path="/terms">{onlineBrand.terms}</ClubLink>
            <ClubLink path="/returns">سياسة الاستبدال والاسترجاع</ClubLink>
            <ClubLink path="/location">الموقع والتواصل والدعم</ClubLink>
          </nav>
        </div>
      </div>
      <div className="mo-width mo-footer-trust">
        <PaymentBrandLogos showTabby={bnpl.tabby} showTamara={bnpl.tamara} showSslCaption={false} />
        <p className="mo-footer-legal">
          منصة سعودية متوافقة مع نظام التجارة الإلكترونية ولوائح حماية البيانات الشخصية (PDPL) · ©{" "}
          {new Date().getFullYear()} يلا ستارت
        </p>
      </div>
    </footer>
  );
}

function MemberSidebar({
  screen,
  gender,
}: {
  readonly screen: string;
  readonly gender: OnlineGender;
}) {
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

function PublicHeader({
  screen,
  member,
  inTunnel,
}: {
  readonly screen: string;
  readonly member: boolean;
  readonly inTunnel: boolean;
}) {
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
              <Link className="mo-primary" href="/online/today">
                {t.today}
              </Link>
            ) : (
              <>
                <Link className="mo-link" href="/online/sign-in">
                  {t.signIn}
                </Link>
                {screen === "store" && (
                  <a className="mo-primary" href="#subscribe">
                    ابدأ رحلتك ←
                  </a>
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
  return (
    <nav className="mo-mobile-bar" aria-label={t.brand}>
      {(screen === "today" ? TODAY_TABS : MOBILE_TABS).map(([href, label, icon]) => (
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

function MemberHeader({ screen }: { readonly screen: string }) {
  return (
    <header className="mo-mobile-head">
      <Link className="mo-brand" href="/online">
        <BrandSignature />
      </Link>
      <div className="mo-mobile-head-actions">
        <Link
          className="mo-mobile-icon-btn"
          href={screen === "today" ? "#member-coach" : "/online/scan"}
          aria-label={screen === "today" ? "تواصل مع المختص" : "محلل الأداء 3D"}
        >
          <Icon name={screen === "today" ? "headset" : "spark"} />
        </Link>
        <Link className="mo-mobile-icon-btn" href="/online/account" aria-label="حسابي والإعدادات">
          <Icon name="user" />
        </Link>
      </div>
    </header>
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
    <div
      className={frameClassName(screen, showMemberShell)}
      data-page={screen}
      data-gender={gender}
      lang="ar"
      dir="rtl"
    >
      {!showMemberShell && <PublicHeader screen={screen} member={member} inTunnel={inTunnel} />}
      {preview && <div className="mo-preview">{t.preview}</div>}
      {showMemberShell ? (
        <div className="mo-app-shell" data-screen={screen}>
          <MemberSidebar screen={screen} gender={gender} />
          <div className="mo-app-content">
            <MemberHeader screen={screen} />
            <main id="main-content" className="mo-app-main" tabIndex={-1}>
              {children}
            </main>
          </div>
        </div>
      ) : (
        <main id="main-content" className="mo-width mo-main" tabIndex={-1}>
          {children}
        </main>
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
  session_open: t.sessionOpen,
  sent: t.linkSent,
  expired: t.linkExpired,
  link_limited: t.linkLimited,
  service_off: t.serviceOff,
  frozen: freezeText.noticeFrozen,
  resumed: freezeText.noticeResumed,
} as const;

/** ما عداها إخفاق أو رفض، فيُعلَن فورًا (`alert`). */
const CONFIRMATIONS: ReadonlySet<string> = new Set(["saved", "sent", "frozen", "resumed"]);

export function Notice({ value }: { value: string | undefined }) {
  const text = Object.entries(notices).find(([key]) => key === value)?.[1];
  return value !== undefined && text ? (
    <p className="mo-notice" role={CONFIRMATIONS.has(value) ? "status" : "alert"}>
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
