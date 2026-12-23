import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/admin/online/online.module.css";
import { Card, PageHeader } from "@/components/admin/ui/kit";
import { Stat, StatGrid } from "@/components/admin/ui/stats";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { readAdminOnlineOverview } from "@/server/admin/online/queries";

type Text = AdminDictionary["online"]["home"];
type SectionKey = keyof Text["sections"];

/** أقسام يلا ستارت بترتيب العمل اليومي أولًا. `people` تحتاج قراءة العملاء، وغيرها مفتوح لقارئ الكتالوج. */
const SECTIONS: readonly { key: SectionKey; href: string; people: boolean }[] = [
  { key: "cases", href: ADMIN_ROUTES.onlineCases, people: true },
  { key: "scans", href: ADMIN_ROUTES.onlineScans, people: true },
  { key: "enrollments", href: ADMIN_ROUTES.onlineEnrollments, people: true },
  { key: "programs", href: ADMIN_ROUTES.onlinePrograms, people: false },
  { key: "content", href: ADMIN_ROUTES.onlineContent, people: false },
];

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().online.home.title };
}

/** لوحة يلا ستارت: أربعة أرقام بروابطها، ثم أقسامه التي يحق للموظف فتحها. */
export default async function OnlineHomePage() {
  const { staff } = await requireStaff("catalog.read");
  const text = getAdminDictionary().online.home;
  const overview = await readAdminOnlineOverview(staff.clubId);
  const seesPeople = hasPermission(staff.role, "customers.read");
  const people = (href: string) => (seesPeople ? href : undefined);
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <StatGrid label={text.statsLabel}>
        <Stat
          label={text.stats.offers}
          value={formatNumber(overview.offersCount)}
          hint={text.stats.offersHint}
          href={ADMIN_ROUTES.onlinePrograms}
        />
        <Stat
          label={text.stats.active}
          value={formatNumber(overview.activeEnrollments)}
          hint={text.stats.activeHint}
          href={people(ADMIN_ROUTES.onlineEnrollments)}
        />
        <Stat
          label={text.stats.cases}
          value={formatNumber(overview.openCases)}
          hint={text.stats.casesHint}
          href={people(ADMIN_ROUTES.onlineCases)}
        />
        <Stat
          label={text.stats.sets}
          value={formatNumber(overview.totalSetsLogged)}
          hint={text.stats.setsHint}
        />
      </StatGrid>
      <Card title={text.sectionsLabel} flush>
        <ul className={styles.sections}>
          {SECTIONS.filter((section) => seesPeople || !section.people).map((section) => (
            <li key={section.key} className={styles.section}>
              <Link href={section.href} prefetch={false} className={styles.sectionLink}>
                {text.sections[section.key].title}
              </Link>
              <p className={styles.sectionLead}>{text.sections[section.key].lead}</p>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
