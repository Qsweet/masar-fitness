import Link from "next/link";
import { CartLink, type CartLinkView } from "@/components/cart/cart-link";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { ACCOUNT_PATH, ONLINE_PATH, ROUTES, STORE_PATH, TRIAL_PATH } from "@/config/routes";
import type { ThemeMode } from "@/config/theme";
import type { Dictionary } from "@/i18n/dictionaries";
import { LOCALES, localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";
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
  /** للمدونة مقال ظاهر بهذه اللغة */
  readonly showBlog: boolean;
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا رابط إليها (‎/online‎ تردّ 404) */
  readonly showOnline: boolean;
  /** في متجر الشركاء عرض مفعّل؛ بلا عرض لا رابط إلى صفحة «قريبًا» (العنوان نفسه يبقى يعمل) */
  readonly showStore: boolean;
  /** رابط السلة وعددها؛ null والشراء الإلكتروني مغلق (لا رابط إلى صفحة 404) */
  readonly cart: CartLinkView | null;
  /** المظهر من كوكي الزائر كما قرأه الخادم */
  readonly theme: ThemeMode;
  /** أول الصفحة واجهة داكنة في المظهرين تمر الترويسة فوقها: تبقى ألوانها داكنة ليُقرأ نصها */
  readonly overDarkHero?: boolean;
  readonly dictionary: Dictionary;
}

function otherLocale(locale: Locale): Locale {
  return LOCALES.find((candidate) => candidate !== locale) ?? locale;
}

/** روابط التنقل بترتيب تصميم المالك: الرئيسية، العضويات، المرافق، البرامج، المدونة، تواصل. */
type NavProps = Pick<
  SiteHeaderProps,
  "locale" | "showBlog" | "showOnline" | "showStore" | "dictionary"
>;

function navLinks({ locale, showBlog, showOnline, showStore, dictionary }: NavProps) {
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
    ...(showStore
      ? [{ href: localizedPath(locale, STORE_PATH), label: storeLabel, isYallaStart: false }]
      : []),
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

/** طول صف الروابط: يحدد في CSS العرض الذي يتسع له كاملًا (القياس في site-header-fit.module.css). */
function navLength({ locale, showOnline }: NavProps): "short" | "medium" | "long" {
  if (locale === "ar") {
    return showOnline ? "medium" : "short";
  }
  return showOnline ? "long" : "medium";
}

function NavLinks({ inMenu, ...props }: NavProps & { readonly inMenu: boolean }) {
  return (
    <>
      {navLinks(props).map((link) =>
        link.isYallaStart ? (
          <YallaStartLink key={link.href} href={link.href} label={link.label} block={inMenu} />
        ) : (
          <Link key={link.href} href={link.href} className={styles.link}>
            {link.label}
          </Link>
        ),
      )}
      {/* في القائمة وحدها: صف سطح المكتب مقيس بعرضه (site-header-fit.module.css)، وله رابط التذييل */}
      {inMenu ? (
        <Link href={localizedPath(props.locale, TRIAL_PATH)} className={styles.link}>
          {props.dictionary.tabs.trial}
        </Link>
      ) : null}
    </>
  );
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

/** شعاران بمقاس واحد، يُظهر النمط منهما ما يناسب أرضية الترويسة؛ المخفي خارج شجرة الوصول. */
function HeaderLogo({ alt }: { readonly alt: string }) {
  const height = "var(--logo-height)";
  return (
    <>
      <Logo variant="lockup" height={height} alt={alt} className={styles.logoNight} preload />
      <Logo variant="lockupDay" height={height} alt={alt} className={styles.logoDay} />
    </>
  );
}

/**
 * الترويسة الثابتة: شفافة فوق الواجهة ثم زجاجية مع التمرير، وفوق واجهة داكنة سوداء في المظهرين. الشعار الرسمي الأفقي في البداية،
 * والروابط النصية في الوسط على الشاشة الواسعة، وتبديل اللغة وزر «اشترك الآن» الأصفر في النهاية.
 * على الجوال قائمة <details> تعمل بلا JavaScript.
 */
export function SiteHeader(props: SiteHeaderProps) {
  const { locale, path, joinHref, cart, dictionary } = props;
  const { showBlog, showOnline, showStore } = props;
  const nav = { locale, dictionary, showBlog, showOnline, showStore };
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
          <HeaderLogo alt={dictionary.club.logoAlt} />
        </Link>
        <nav aria-label={dictionary.nav.main} className={styles.nav}>
          <NavLinks {...nav} inMenu={false} />
        </nav>
        <div className={styles.actions}>
          <LanguageLink {...props} />
          <ThemeToggle
            serverTheme={props.theme}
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
              <NavLinks {...nav} inMenu />
            </nav>
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
