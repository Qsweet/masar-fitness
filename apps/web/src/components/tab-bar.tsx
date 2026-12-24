import Link from "next/link";
import { YallaStartPortalGlyph } from "@/components/ui/yalla-start-portal-glyph";
import { Icon, type IconName } from "@/components/ui/icon";
import { ACCOUNT_PATH, ONLINE_PATH, ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import styles from "./tab-bar.module.css";

interface TabBarProps {
  readonly locale: Locale;
  /** مسار الصفحة الحالية بلا بادئة لغة: يحدد التبويب النشط */
  readonly path: string;
  readonly showBlog: boolean;
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا تبويب لها (‎/online‎ تردّ 404) */
  readonly showOnline: boolean;
  readonly whatsappHref: string;
  readonly dictionary: Dictionary;
}

interface Tab {
  readonly key: string;
  readonly href: string;
  readonly icon: IconName;
  readonly label: string;
  /** المسار الذي يجعله نشطًا (هو أو ما تحته)؛ غائب لما لا صفحة له */
  readonly section?: string;
  readonly external?: boolean;
  readonly centerOrb?: boolean;
}

function tabs({
  locale,
  showBlog,
  showOnline,
  whatsappHref,
  dictionary,
}: Omit<TabBarProps, "path">): Tab[] {
  const { tabs: labels } = dictionary;
  const home = localizedPath(locale);
  const all: Tab[] = [
    { key: "home", href: home, icon: "home", label: labels.home, section: ROUTES.home },
    {
      key: "memberships",
      href: localizedPath(locale, ROUTES.memberships),
      icon: "award",
      label: labels.memberships,
      section: ROUTES.memberships,
    },
    { key: "services", href: `${home}#services`, icon: "grid", label: labels.services },
    {
      key: "yalla-start",
      href: ONLINE_PATH,
      icon: "spark",
      label: locale === "ar" ? "يلا ستارت" : "Yalla Start",
      section: ONLINE_PATH,
      centerOrb: true,
    },
    {
      key: "blog",
      href: localizedPath(locale, ROUTES.blog),
      icon: "book",
      label: labels.blog,
      section: ROUTES.blog,
    },
    { key: "whatsapp", href: whatsappHref, icon: "chat", label: labels.whatsapp, external: true },
    {
      key: "bookings",
      href: localizedPath(locale, "/trial"),
      icon: "calendar",
      label: locale === "ar" ? "تجربة مجانية" : "Free Trial",
      section: "/trial",
    },
    {
      key: "account",
      href: localizedPath(locale, ACCOUNT_PATH),
      icon: "user",
      label: labels.account,
      section: ACCOUNT_PATH,
    },
  ];
  return all.filter(
    (tab) => (showOnline || tab.key !== "yalla-start") && (showBlog || tab.key !== "blog"),
  );
}

function isActive(tab: Tab, path: string): boolean {
  if (tab.section === undefined) {
    return false;
  }
  return tab.section === ROUTES.home
    ? path === ROUTES.home
    : path === tab.section || path.startsWith(`${tab.section}/`);
}

/**
 * شريط التبويب السفلي على الهاتف: الرئيسية والعضويات والبرامج والمدونة وواتساب أولًا (القرار 153)، ثم
 * التجربة المجانية وحسابي، وزر «يلا ستارت» المرتفع والمنصة مفتوحة. ما لا يتسع له العرض يُمرَّر إليه أفقيًا.
 */
export function TabBar(props: TabBarProps) {
  return (
    <nav aria-label={props.dictionary.tabs.label} className={styles.bar}>
      <ul className={styles.list}>
        {tabs(props).map((tab) => {
          const active = isActive(tab, props.path);
          if (tab.centerOrb === true) {
            return (
              <li key={tab.key} className={styles.centerSlot}>
                {/* تنقل كامل لا `<Link>`: قد تكون يلا ستارت على مضيف آخر، ولوثيقتها ترويسات تخصها */}
                <a
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={styles.centerOrbLink}
                >
                  <span className={styles.centerOrb} aria-hidden="true">
                    <YallaStartPortalGlyph className={styles.centerOrbGlyph} />
                    <span className={styles.centerOrbPulse} />
                  </span>
                  <span className={styles.centerOrbLabel}>{tab.label}</span>
                </a>
              </li>
            );
          }
          const content = (
            <>
              <Icon name={tab.icon} />
              <span>{tab.label}</span>
            </>
          );
          return (
            <li key={tab.key}>
              {tab.external === true ? (
                <a href={tab.href} rel="noopener noreferrer" className={styles.tab}>
                  {content}
                </a>
              ) : (
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(styles.tab, active && styles.active)}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
