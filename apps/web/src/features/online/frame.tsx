import { YALLA_LEGAL_ROUTES, type LegalPage } from "@/config/routes";
import { RIYAL_SIGN } from "@/i18n/format";
import type { OnlineGender } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import Link from "next/link";
import type { ReactNode } from "react";
import { PrivacySettingsButton } from "@/components/tracking/privacy-settings-button";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { consentAr } from "@/i18n/dictionaries/consent-ar";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { freezeText } from "@/i18n/dictionaries/online-freeze-ar";
import { periodText } from "@/i18n/dictionaries/online-period-ar";
import { onlineLegal } from "@/i18n/dictionaries/online-legal-ar";
import { onlineBrand } from "@/i18n/dictionaries/online-brand-ar";
import { BrandSignature } from "./brand";
import { ClubLink } from "./club-link";
import { MemberHeader, MemberSidebar, OnlineMobileBar } from "./member-nav";

/** صفحات عامة: تظهر بإطار الموقع وتذييله ولو كان القارئ مشتركًا. */
const PUBLIC_SCREENS = new Set(["store", "contract", ...Object.keys(YALLA_LEGAL_ROUTES)]);
const TUNNEL_SCREENS = new Set(["survey", "activate", "payment"]);

function frameClassName(screen: string, showShell: boolean): string {
  if (screen === "store") return "mo mo-landing";
  return showShell ? "mo mo-has-bar mo-has-sidebar" : "mo";
}

/** إيقاف القياس (القرار 216): الاختيار لكل نطاق وحده، فيلزم زره هنا لا في موقع النادي فقط. */
function PrivacySettings({ active }: { readonly active: boolean | undefined }) {
  return active !== true ? null : (
    <PrivacySettingsButton label={consentAr.settingsLink} className="mo-privacy-settings" />
  );
}

function OnlineStandaloneFooter({
  legalPages,
  trackingActive,
}: {
  readonly legalPages: readonly LegalPage[];
  readonly trackingActive: boolean | undefined;
}) {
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
            <PrivacySettings active={trackingActive} />
            {legalPages.map((page) => (
              <Link key={page} href={YALLA_LEGAL_ROUTES[page]}>
                {onlineLegal[page].title}
              </Link>
            ))}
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

export function OnlineFrame({
  children,
  preview,
  screen,
  member,
  gender = "male",
  legalPages,
  trackingActive,
}: {
  children: ReactNode;
  preview: boolean;
  screen: string;
  member: boolean;
  gender?: OnlineGender;
  /** صفحتا يلا ستارت القانونيتان المنشورتان: لا رابط لغيرهما. */
  legalPages: readonly LegalPage[];
  /** في الصفحة وسوم قياس: يظهر زر إيقافها. */
  trackingActive?: boolean;
}) {
  const inTunnel = TUNNEL_SCREENS.has(screen);
  const showMemberShell = member && !PUBLIC_SCREENS.has(screen) && !inTunnel;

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
              <PrivacySettings active={trackingActive} />
            </main>
          </div>
        </div>
      ) : (
        <main id="main-content" className="mo-width mo-main" tabIndex={-1}>
          {children}
        </main>
      )}
      {!inTunnel && !showMemberShell && (
        <OnlineStandaloneFooter legalPages={legalPages} trackingActive={trackingActive} />
      )}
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
  link_renewed: t.linkRenewed,
  link_limited: t.linkLimited,
  service_off: t.serviceOff,
  frozen: freezeText.noticeFrozen,
  resumed: freezeText.noticeResumed,
  period_added: periodText.added,
} as const;

/** ما عداها إخفاق أو رفض، فيُعلَن فورًا (`alert`). */
const CONFIRMATIONS: ReadonlySet<string> = new Set([
  "saved",
  "sent",
  "frozen",
  "resumed",
  "period_added",
]);

export function Notice({ value }: { value: string | undefined }) {
  const text = Object.entries(notices).find(([key]) => key === value)?.[1];
  return value !== undefined && text ? (
    <p className="mo-notice" role={CONFIRMATIONS.has(value) ? "status" : "alert"}>
      {text}
    </p>
  ) : null;
}

/** `level={1}`: للشاشة التي عنوان بطاقتها هو عنوان الصفحة الوحيد (الدخول والتفعيل)، بالمظهر نفسه. */
export function Card({
  children,
  title,
  level = 2,
}: {
  children: ReactNode;
  title?: string;
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <section className="mo-card">
      {title && <Heading className="mo-card-title">{title}</Heading>}
      {children}
    </section>
  );
}

const MINOR_UNITS_PER_RIYAL = 100;

/** أرقام 0-9 كبقية الموقع، وبلا كسور للمبلغ الصحيح («499» لا «499.00»). */
export function moneyLabel(minor: number, currency: string) {
  return new Intl.NumberFormat("ar-SA-u-nu-latn", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
    trailingZeroDisplay: "stripIfInteger",
  })
    .formatToParts(minor / MINOR_UNITS_PER_RIYAL)
    .map((part) => (part.type === "currency" ? RIYAL_SIGN : part.value))
    .join("");
}
