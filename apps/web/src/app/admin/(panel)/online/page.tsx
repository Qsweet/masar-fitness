import { hasPermission, type Permission } from "@masar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/admin/online/online.module.css";
import { Card, PageHeader } from "@/components/admin/ui/kit";
import { readTrialCounts, TrialStats } from "@/components/admin/online/trial-stats";
import { Stat, StatGrid } from "@/components/admin/ui/stats";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { readAdminOnlineOverview } from "@/server/admin/online/queries";

type Text = AdminDictionary["online"]["home"];
type SectionKey = keyof Text["sections"];

/**
 * أقسام يلا ستارت بترتيب العمل اليومي أولًا، وكل قسم بصلاحية صفحته نفسها: الاستفسارات والقراءات بيانات
 * صحية (`health.read`، القرار 159)، والمشتركون لمن يرى العملاء، ومحرر المحتوى لمن ينشر.
 */
const SECTIONS: readonly { key: SectionKey; href: string; needs: Permission }[] = [
  { key: "cases", href: ADMIN_ROUTES.onlineCases, needs: "health.read" },
  { key: "scans", href: ADMIN_ROUTES.onlineScans, needs: "health.read" },
  { key: "enrollments", href: ADMIN_ROUTES.onlineEnrollments, needs: "customers.read" },
  { key: "programs", href: ADMIN_ROUTES.onlinePrograms, needs: "catalog.read" },
  { key: "content", href: ADMIN_ROUTES.onlineContent, needs: "content.publish" },
  { key: "legal", href: ADMIN_ROUTES.contentSettings, needs: "content.read" },
];

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().online.home.title };
}

/** لوحة يلا ستارت: أربعة أرقام بروابطها، ثم أقسامه التي يحق للموظف فتحها. */
export default async function OnlineHomePage() {
  const { staff } = await requireStaff("catalog.read");
  const text = getAdminDictionary().online.home;
  const can = (permission: Permission) => hasPermission(staff.role, permission);
  const [overview, trials] = await Promise.all([
    readAdminOnlineOverview(staff.clubId),
    can("customers.read") ? readTrialCounts(staff.clubId) : null,
  ]);
  const link = (href: string, needs: Permission) => (can(needs) ? href : undefined);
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
          href={link(ADMIN_ROUTES.onlineEnrollments, "customers.read")}
        />
        <Stat
          label={text.stats.cases}
          value={formatNumber(overview.openCases)}
          hint={text.stats.casesHint}
          href={link(ADMIN_ROUTES.onlineCases, "health.read")}
        />
        <Stat
          label={text.stats.sets}
          value={formatNumber(overview.totalSetsLogged)}
          hint={text.stats.setsHint}
        />
      </StatGrid>
      {trials !== null && <TrialStats counts={trials} />}
      <Card title={text.sectionsLabel} flush>
        <ul className={styles.sections}>
          {SECTIONS.filter((section) => can(section.needs)).map((section) => (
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
