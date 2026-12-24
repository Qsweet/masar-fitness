import Link from "next/link";
import { YallaStartPortalGlyph } from "@/components/ui/yalla-start-portal-glyph";
import { Icon, type IconName } from "@/components/ui/icon";
import { ACCOUNT_PATH, ONLINE_PATH, ROUTES, TRIAL_PATH } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import styles from "./tab-bar.module.css";

interface TabBarProps {
  readonly locale: Locale;
  /** مسار الصفحة الحالية بلا بادئة لغة: يحدد التبويب النشط */
  readonly path: string;
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا تبويب لها (‎/online‎ تردّ 404) */
  readonly showOnline: boolean;
  readonly dictionary: Dictionary;
}

interface Tab {
  readonly key: string;
  readonly href: string;
  readonly icon: IconName;
  readonly label: string;
  /** المسار الذي يجعله نشطًا (هو أو ما تحته) */
  readonly section: string;
  readonly centerOrb?: boolean;
}

function tabs({ locale, showOnline, dictionary }: Omit<TabBarProps, "path">): Tab[] {
  const { tabs: labels } = dictionary;
  const page = (section: string) => ({ href: localizedPath(locale, section), section });
  const yallaStart: Tab = {
    key: "yalla-start",
    href: ONLINE_PATH,
    icon: "spark",
    label: labels.yallaStart,
    section: ONLINE_PATH,
    centerOrb: true,
  };
  return [
    { key: "home", ...page(ROUTES.home), icon: "home", label: labels.home },
    { key: "memberships", ...page(ROUTES.memberships), icon: "award", label: labels.memberships },
    ...(showOnline ? [yallaStart] : []),
    { key: "trial", ...page(TRIAL_PATH), icon: "calendar", label: labels.trial },
    { key: "account", ...page(ACCOUNT_PATH), icon: "user", label: labels.account },
  ];
}

function isActive(tab: Tab, path: string): boolean {
  return tab.section === ROUTES.home
    ? path === ROUTES.home
    : path === tab.section || path.startsWith(`${tab.section}/`);
}

/**
 * شريط التبويب السفلي على الهاتف: قصير لا يُمرَّر أفقيًا (قرار المالك، القرار 154): الرئيسية والعضويات و«يلا
 * ستارت» المرتفعة والمنصة مفتوحة، ثم التجربة المجانية وحسابي. البرامج والمدونة في قائمة الهاتف، وواتساب زر
 * عائم فوق الشريط.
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
          return (
            <li key={tab.key}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cx(styles.tab, active && styles.active)}
              >
                <Icon name={tab.icon} />
                <span>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
