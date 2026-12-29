import { PROGRAM_IDS, type SettingValues } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { PrivacySettingsButton } from "@/components/tracking/privacy-settings-button";
import { Logo } from "@/components/ui/logo";
import {
  ACCOUNT_PATH,
  COMPLAINT_ROUTES,
  LEGAL_ROUTES,
  PROGRAM_ROUTES,
  ROUTES,
  TRIAL_PATH,
} from "@/config/routes";
import type { ThemeMode } from "@/config/theme";
import {
  addressLine,
  directionsUrl,
  phoneDisplay,
  phoneHref,
  whatsappUrl,
} from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { FooterHours, LegalIds, PaymentMarks, SocialLinks } from "./footer-parts";
import { ThemeToggle } from "./theme-toggle";
import type { HoursView } from "./home/hours-view";
import styles from "./site-footer.module.css";

interface SiteFooterProps {
  readonly locale: Locale;
  /** منصة قياس مفعّلة: رابط «إعدادات الخصوصية» يفتح إيقاف القياس وتعديله. */
  readonly trackingActive?: boolean;
  /** للمدونة مقال ظاهر بهذه اللغة */
  readonly showBlog: boolean;
  /** قسم الأسئلة الشائعة ظاهر وفيه سؤال بهذه اللغة: رابطه في «روابط سريعة». */
  readonly showFaq: boolean;
  /** الشكاوى مفتوحة (القرار 185): رابطها بعد الحساب. */
  readonly showComplaints: boolean;
  /** الشراء الإلكتروني مفتوح: صف طرق الدفع بدل السطر الصادق عن واتساب */
  readonly checkoutEnabled: boolean;
  readonly dictionary: Dictionary;
  /** الإعدادات المنظَّمة المنشورة: التواصل والحسابات والحقائق وشعارات الدفع والصفحتان القانونيتان. */
  readonly settings: SettingValues;
  /** الأوقات السارية اليوم. */
  readonly hours: HoursView;
  /** المظهر من كوكي الزائر كما قرأه الخادم. */
  readonly theme: ThemeMode;
}

interface FooterLink {
  readonly href: string;
  readonly label: string;
}

function LinkColumn({ title, links }: { readonly title: string; readonly links: FooterLink[] }) {
  return (
    <nav aria-label={title}>
      <h2 className={styles.heading}>{title}</h2>
      <ul className={styles.links}>
        {links.map((link) => (
          <li key={link.label}>
            <Link href={link.href}>{link.label}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** العضويات والخدمات: ما يُشترى أو يُحجز. */
function offerLinks({ locale, dictionary }: SiteFooterProps): FooterLink[] {
  const { items } = dictionary.services;
  return [
    { href: localizedPath(locale, ROUTES.memberships), label: dictionary.nav.memberships },
    ...PROGRAM_IDS.map((id) => ({
      href: localizedPath(locale, PROGRAM_ROUTES[id]),
      label: items[id].name,
    })),
    { href: localizedPath(locale, TRIAL_PATH), label: dictionary.tabs.trial },
  ];
}

/** المرافق والموقع، ثم المدونة والأداتان، ثم الحساب. */
function pageLinks(props: SiteFooterProps): FooterLink[] {
  const { locale, showBlog, showFaq, showComplaints, dictionary } = props;
  const { nav, footer, complaints } = dictionary;
  return [
    { href: localizedPath(locale, ROUTES.facilities), label: nav.facilities },
    { href: localizedPath(locale, ROUTES.location), label: nav.location },
    ...(showFaq ? [{ href: `${localizedPath(locale)}#faq`, label: footer.faq }] : []),
    ...(showBlog ? [{ href: localizedPath(locale, ROUTES.blog), label: dictionary.blog.nav }] : []),
    { href: localizedPath(locale, ROUTES.costPerVisit), label: dictionary.tools.footerLink },
    { href: localizedPath(locale, ROUTES.fitnessAssessment), label: dictionary.fitnessCheck.title },
    { href: localizedPath(locale, ACCOUNT_PATH), label: nav.account },
    ...(showComplaints
      ? [{ href: localizedPath(locale, COMPLAINT_ROUTES.form), label: complaints.link }]
      : []),
  ];
}

function Brand({ dictionary, settings }: Pick<SiteFooterProps, "dictionary" | "settings">) {
  return (
    <div className={cx(styles.brand, styles.wide)}>
      <span className={styles.logo}>
        <Logo variant="stacked" height="var(--footer-logo-height)" alt={dictionary.club.logoAlt} />
      </span>
      <p>{dictionary.footer.tagline}</p>
      <SocialLinks social={settings["club.social"]} dictionary={dictionary} />
    </div>
  );
}

/** التواصل من إعداد `club.contact`: العنوان ورابط الاتجاهات، والهاتف، وواتساب، والبريد حين أُدخل. */
function ContactColumn({ locale, dictionary, settings, hours }: SiteFooterProps) {
  const contact = settings["club.contact"];
  const { footer, location } = dictionary;
  return (
    <div className={styles.wide}>
      <h2 className={styles.heading}>{footer.contact}</h2>
      <ul className={styles.contact}>
        <li>
          <Icon name="pin" />
          <span>
            {addressLine(contact, locale)}
            <a
              href={directionsUrl(contact)}
              rel="noopener noreferrer"
              className={styles.directions}
            >
              {footer.directions}
            </a>
          </span>
        </li>
        <li>
          <Icon name="phone" />
          <a href={phoneHref(contact)}>
            <bdi>{phoneDisplay(contact)}</bdi>
          </a>
        </li>
        <li>
          <Icon name="whatsapp" />
          <a href={whatsappUrl(contact, location.whatsappMessage)} rel="noopener noreferrer">
            {location.whatsapp}
          </a>
        </li>
        {contact.email === "" ? null : (
          <li>
            <Icon name="mail" />
            <a href={`mailto:${contact.email}`}>
              <bdi>{contact.email}</bdi>
            </a>
          </li>
        )}
      </ul>
      <FooterHours dictionary={dictionary} hours={hours} />
    </div>
  );
}

/**
 * الروابط القانونية: الخصوصية دائمًا، والشروط والاسترجاع حين نشرهما المالك بعد المراجعة القانونية،
 * و«إعدادات الخصوصية» حين يوجد ما يُوافَق عليه.
 */
function LegalLinks({ locale, trackingActive, dictionary, settings }: SiteFooterProps) {
  const { consent, footer } = dictionary;
  return (
    <nav className={styles.privacy} aria-label={footer.legal}>
      <Link href={localizedPath(locale, ROUTES.privacy)}>{consent.privacyLink}</Link>
      {settings["legal.terms"].published ? (
        <Link href={localizedPath(locale, LEGAL_ROUTES.terms)}>{footer.terms}</Link>
      ) : null}
      {settings["legal.returns"].published ? (
        <Link href={localizedPath(locale, LEGAL_ROUTES.returns)}>{footer.returns}</Link>
      ) : null}
      {trackingActive === true ? (
        <PrivacySettingsButton label={consent.settingsLink} className={styles.privacyButton} />
      ) : null}
    </nav>
  );
}

/**
 * الشريط السفلي: الحقوق، وشعارات طرق الدفع المفعّلة، والروابط القانونية، والسجلات حين فُعّل عرضها،
 * والسطر الصادق عن واتساب ما دام الشراء الإلكتروني مغلقًا.
 */
function BottomBar(props: SiteFooterProps) {
  const { checkoutEnabled, dictionary, settings } = props;
  const { footer, club } = dictionary;
  return (
    <div className={cx("container", styles.bottom)}>
      <p className={styles.rights}>
        © <bdi>{new Date().getFullYear()}</bdi> {club.name}. {footer.rights}.
      </p>
      <PaymentMarks
        marks={settings["club.paymentMarks"]}
        dictionary={dictionary}
        bnpl={bnplAvailability(process.env)}
      />
      <div className={styles.legalRow}>
        <LegalLinks {...props} />
        <ThemeToggle
          serverTheme={props.theme}
          toLightLabel={dictionary.nav.themeToLight}
          toDarkLabel={dictionary.nav.themeToDark}
        />
      </div>
      <LegalIds facts={settings["club.facts"]} dictionary={dictionary} />
      {checkoutEnabled ? null : <p className={styles.note}>{footer.joinNote}</p>}
    </div>
  );
}

/**
 * التذييل الداكن بأربعة أعمدة: العلامة والحسابات، العضويات والخدمات، الصفحات، التواصل. كل قيمة فيه من المحتوى
 * المنشور (القاموس والإعدادات المنظَّمة): لا رقم ولا رابط مكتوب في المكوّن.
 */
export function SiteFooter(props: SiteFooterProps) {
  const { dictionary } = props;
  return (
    <footer className={styles.footer}>
      <div className={cx("container", styles.inner)}>
        <Brand dictionary={dictionary} settings={props.settings} />
        <LinkColumn title={dictionary.footer.programs} links={offerLinks(props)} />
        <LinkColumn title={dictionary.footer.pages} links={pageLinks(props)} />
        <ContactColumn {...props} />
      </div>
      <BottomBar {...props} />
    </footer>
  );
}
