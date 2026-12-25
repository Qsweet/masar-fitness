import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { BrandSignature } from "./brand";

/** تنقل بوابة المشترك: الشريط الجانبي ورأس الجوال وشريطه السفلي. */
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

export function MemberSidebar({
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

export function OnlineMobileBar({ screen }: { readonly screen: string }) {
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

export function MemberHeader({ screen }: { readonly screen: string }) {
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
