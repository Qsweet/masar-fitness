import { PROGRAM_IDS } from "@masar/domain";
import Link from "next/link";
import { CartLink, type CartLinkView } from "@/components/cart/cart-link";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import {
  ACCOUNT_PATH,
  ONLINE_PATH,
  PROGRAM_ROUTES,
  ROUTES,
  STORE_PATH,
  TRIAL_PATH,
} from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { LOCALES, localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { DetailsMenu } from "./details-menu";
import { YallaStartLink } from "./yalla-start-link";
import styles from "./site-header.module.css";
import fit from "./site-header-fit.module.css";

interface SiteHeaderProps {
  readonly locale: Locale;
  /** مسار الصفحة الحالية بلا بادئة لغة، ليقود تبديل اللغة إلى الصفحة نفسها. */
  readonly path: string;
  /** وجهة «اشترك»: قسم الاشتراكات في الصفحة نفسها إن وُجد، وإلا صفحة الاشتراكات. */
  readonly joinHref: string;
  /** مسار بديل اللغة الأخرى لصفحة بلا ترجمة؛ غائب: الصفحة نفسها */
  readonly alternatePath?: string | undefined;
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا رابط إليها (‎/online‎ تردّ 404) */
  readonly showOnline: boolean;
  /** في متجر الشركاء عرض مفعّل؛ بلا عرض لا رابط إلى صفحة «قريبًا» (العنوان نفسه يبقى يعمل) */
  readonly showStore: boolean;
  /** رابط السلة وعددها؛ null وهي فارغة أو الشراء الإلكتروني مغلق */
  readonly cart: CartLinkView | null;
  /** أول الصفحة واجهة داكنة في المظهرين تمر الترويسة فوقها: تبقى ألوانها داكنة ليُقرأ نصها */
  readonly overDarkHero?: boolean;
  readonly dictionary: Dictionary;
}

function otherLocale(locale: Locale): Locale {
  return LOCALES.find((candidate) => candidate !== locale) ?? locale;
}

type NavProps = Pick<SiteHeaderProps, "locale" | "showOnline" | "showStore" | "dictionary">;

function NavLink({ href, label }: { readonly href: string; readonly label: string }) {
  return (
    <Link href={href} className={styles.link}>
      {label}
    </Link>
  );
}

/** صفحات الخدمات الثلاث بأسمائها. */
function ServiceLinks({ locale, dictionary }: Pick<NavProps, "locale" | "dictionary">) {
  return PROGRAM_IDS.map((id) => (
    <NavLink
      key={id}
      href={localizedPath(locale, PROGRAM_ROUTES[id])}
      label={dictionary.services.items[id].name}
    />
  ));
}

function StoreLink({ locale, showStore }: NavProps) {
  return showStore ? (
    <NavLink
      href={localizedPath(locale, STORE_PATH)}
      label={locale === "ar" ? "المتجر" : "Store"}
    />
  ) : null;
}

/** صف سطح المكتب (القرار 175): العضويات، الخدمات بقائمتها، المرافق، الموقع والأوقات، يلا ستارت. */
function DesktopNav(props: NavProps) {
  const { locale, showOnline, dictionary } = props;
  const { nav } = dictionary;
  return (
    <>
      <NavLink href={localizedPath(locale, ROUTES.memberships)} label={nav.memberships} />
      <DetailsMenu
        className={styles.services}
        summary={
          <>
            {nav.services}
            <Icon name="chevron" />
          </>
        }
      >
        <div className={styles.menuPanel}>
          <ServiceLinks locale={locale} dictionary={dictionary} />
        </div>
      </DetailsMenu>
      <NavLink href={localizedPath(locale, ROUTES.facilities)} label={nav.facilities} />
      <NavLink href={localizedPath(locale, ROUTES.location)} label={nav.location} />
      <StoreLink {...props} />
      {showOnline ? <YallaStartLink href={ONLINE_PATH} label={nav.online} block={false} /> : null}
    </>
  );
}

/**
 * القائمة: على الهاتف ما ليس في شريط التبويب وحده (الشريط: الرئيسية والعضويات والتجربة ويلا ستارت وحسابي).
 * وعلى اللوحي، ولا شريط فيه، تضاف روابط الشريط أولًا.
 */
function MobileNav(props: NavProps) {
  const { locale, showOnline, dictionary } = props;
  const { nav } = dictionary;
  return (
    <>
      <div className={styles.tabless}>
        <NavLink href={localizedPath(locale, ROUTES.memberships)} label={nav.memberships} />
        <NavLink href={localizedPath(locale, TRIAL_PATH)} label={dictionary.tabs.trial} />
        {showOnline ? <YallaStartLink href={ONLINE_PATH} label={nav.online} block /> : null}
      </div>
      <p className={styles.menuGroup}>{nav.services}</p>
      <ServiceLinks locale={locale} dictionary={dictionary} />
      <hr className={styles.menuRule} />
      <NavLink href={localizedPath(locale, ROUTES.facilities)} label={nav.facilities} />
      <NavLink href={localizedPath(locale, ROUTES.location)} label={nav.location} />
      <StoreLink {...props} />
    </>
  );
}

const NAV_LENGTHS = ["short", "medium", "long", "longest"] as const;

/** طول صف الروابط: يحدد في CSS العرض الذي يتسع له كاملًا (القياس في site-header-fit.module.css). */
function navLength({ locale, showOnline, showStore }: NavProps) {
  const extra = [locale !== "ar", showOnline, showStore].filter(Boolean).length;
  return NAV_LENGTHS[extra];
}

/** تبديل اللغة إلى الصفحة نفسها، أو إلى بديلها حين لا ترجمة لها. */
function LanguageLink({ locale, path, alternatePath, dictionary }: SiteHeaderProps) {
  const alternate = otherLocale(locale);
  return (
    <Link
      href={localizedPath(alternate, alternatePath ?? path)}
      hrefLang={alternate}
      lang={alternate}
      className={styles.language}
    >
      {dictionary.nav.switchLanguage}
    </Link>
  );
}

/**
 * الترويسة الثابتة: شفافة فوق الواجهة ثم زجاجية مع التمرير، وفوق واجهة داكنة سوداء في المظهرين. الشعار الرسمي الأفقي في البداية،
 * والروابط النصية في الوسط على الشاشة الواسعة، وتبديل اللغة وزر «اشترك الآن» الأصفر في النهاية.
 * على الجوال قائمة <details> تعمل بلا JavaScript.
 */
export function SiteHeader(props: SiteHeaderProps) {
  const { locale, path, joinHref, cart, dictionary } = props;
  const { showOnline, showStore } = props;
  const nav = { locale, dictionary, showOnline, showStore };
  return (
    <header
      className={cx(styles.header, fit.bar)}
      data-surface={props.overDarkHero === true ? "dark" : undefined}
    >
      <div
        className={cx(styles.inner, fit.row)}
        data-nav={navLength(nav)}
        data-cart={cart === null ? undefined : ""}
      >
        <Link href={localizedPath(locale)} className={styles.brand}>
          <Logo
            variant="lockup"
            height="var(--logo-height)"
            alt={dictionary.club.logoAlt}
            preload
          />
        </Link>
        <nav aria-label={dictionary.nav.main} className={styles.nav}>
          <DesktopNav {...nav} />
        </nav>
        <div className={styles.actions}>
          <LanguageLink {...props} />
          <Link
            href={localizedPath(locale, ACCOUNT_PATH)}
            className={cx(styles.account, path === ACCOUNT_PATH && styles.accountActive)}
          >
            <Icon name="user" />
            <span>{dictionary.nav.account}</span>
          </Link>
          {cart === null ? null : <CartLink {...cart} />}
          <Link href={joinHref} className={styles.cta}>
            <span>{dictionary.nav.join}</span>
            <Icon name="arrow" />
          </Link>
          <DetailsMenu
            className={styles.menu}
            summary={
              <>
                <Icon name="menu" />
                <span className="sr-only">{dictionary.nav.menu}</span>
              </>
            }
          >
            <nav aria-label={dictionary.nav.mobile} className={styles.menuPanel}>
              <MobileNav {...nav} />
            </nav>
          </DetailsMenu>
        </div>
      </div>
    </header>
  );
}
