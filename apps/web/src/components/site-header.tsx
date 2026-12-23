import Link from "next/link";
import { CartLink, type CartLinkView } from "@/components/cart/cart-link";
import { YallaStartPortalGlyph } from "@/components/ui/yalla-start-portal-glyph";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { ACCOUNT_PATH, ONLINE_PATH, ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { LOCALES, localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";
import styles from "./site-header.module.css";

interface SiteHeaderProps {
  readonly locale: Locale;
  /** مسار الصفحة الحالية بلا بادئة لغة، ليقود تبديل اللغة إلى الصفحة نفسها. */
  readonly path: string;
  /** وجهة «اشترك»: قسم الاشتراكات في الصفحة نفسها إن وُجد، وإلا صفحة الاشتراكات. */
  readonly joinHref: string;
  /** مسار بديل اللغة الأخرى لصفحة بلا ترجمة؛ غائب: الصفحة نفسها */
  readonly alternatePath?: string | undefined;
  /** للمدونة مقال ظاهر بهذه اللغة */
  readonly showBlog: boolean;
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا رابط إليها (‎/online‎ تردّ 404) */
  readonly showOnline: boolean;
  /** رابط السلة وعددها؛ null والشراء الإلكتروني مغلق (لا رابط إلى صفحة 404) */
  readonly cart: CartLinkView | null;
  readonly dictionary: Dictionary;
}

function otherLocale(locale: Locale): Locale {
  return LOCALES.find((candidate) => candidate !== locale) ?? locale;
}

/** روابط التنقل بترتيب تصميم المالك: الرئيسية، العضويات، المرافق، البرامج، المدونة، تواصل. */
type NavProps = Pick<SiteHeaderProps, "locale" | "showBlog" | "showOnline" | "dictionary">;

function navLinks({ locale, showBlog, showOnline, dictionary }: NavProps) {
  const home = localizedPath(locale);
  const { nav } = dictionary;
  const yallaStartLabel = locale === "ar" ? "يلا ستارت" : "Yalla Start";
  const storeLabel = locale === "ar" ? "المتجر" : "Store";
  return [
    { href: home, label: nav.home, isYallaStart: false },
    {
      href: localizedPath(locale, ROUTES.memberships),
      label: nav.memberships,
      isYallaStart: false,
    },
    ...(showOnline ? [{ href: ONLINE_PATH, label: yallaStartLabel, isYallaStart: true }] : []),
    { href: localizedPath(locale, "/store"), label: storeLabel, isYallaStart: false },
    { href: `${home}#facilities`, label: nav.facilities, isYallaStart: false },
    { href: `${home}#services`, label: nav.services, isYallaStart: false },
    ...(showBlog
      ? [
          {
            href: localizedPath(locale, ROUTES.blog),
            label: dictionary.blog.nav,
            isYallaStart: false,
          },
        ]
      : []),
    { href: `${home}#contact`, label: nav.contact, isYallaStart: false },
  ];
}

function NavLinks(props: NavProps) {
  return (
    <>
      {navLinks(props).map((link) =>
        link.isYallaStart ? (
          // تنقل كامل لا `<Link>`: قد تكون يلا ستارت على مضيف آخر، ولوثيقتها ترويسات تخصها (الكاميرا)
          <a key={link.href} href={link.href} className={styles.yallaStartPortal}>
            <span className={styles.yallaStartIconWrap} aria-hidden="true">
              <YallaStartPortalGlyph className={styles.yallaStartGlyph} />
            </span>
            <span className={styles.yallaStartLabel}>{link.label}</span>
            <span className={styles.yallaStartPulse} aria-hidden="true" />
          </a>
        ) : (
          <Link key={link.href} href={link.href} className={styles.link}>
            {link.label}
          </Link>
        ),
      )}
    </>
  );
}

/**
 * الترويسة الثابتة: شفافة فوق الواجهة ثم سوداء زجاجية مع التمرير. الشعار الرسمي الأفقي في البداية،
 * والروابط النصية في الوسط على الشاشة الواسعة، وتبديل اللغة وزر «اشترك الآن» الأصفر في النهاية.
 * على الجوال قائمة <details> تعمل بلا JavaScript.
 */
export function SiteHeader(props: SiteHeaderProps) {
  const { locale, path, joinHref, showBlog, showOnline, cart, dictionary } = props;
  const nav = { locale, showBlog, showOnline, dictionary };
  const alternate = otherLocale(locale);
  const alternatePath = props.alternatePath ?? path;
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href={localizedPath(locale)} className={styles.brand}>
          <Logo
            variant="lockup"
            height="var(--logo-height)"
            alt={dictionary.club.logoAlt}
            preload
          />
        </Link>
        <nav aria-label={dictionary.nav.main} className={styles.nav}>
          <NavLinks {...nav} />
        </nav>
        <div className={styles.actions}>
          <Link
            href={localizedPath(alternate, alternatePath)}
            hrefLang={alternate}
            lang={alternate}
            className={styles.language}
          >
            {dictionary.nav.switchLanguage}
          </Link>
          <ThemeToggle
            toLightLabel={dictionary.nav.themeToLight}
            toDarkLabel={dictionary.nav.themeToDark}
          />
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
          <MobileMenu
            label={dictionary.nav.menu}
            icon={<Icon name="menu" />}
            className={styles.menu}
          >
            <nav aria-label={dictionary.nav.mobile} className={styles.menuPanel}>
              <NavLinks {...nav} />
            </nav>
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
