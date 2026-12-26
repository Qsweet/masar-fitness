import { listServiceCoaches, type AdminCoach } from "@masar/db";
import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/admin/services/services.module.css";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { SERVICE_ROUTES, serviceCoachPath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.coaches.title };
}

function CoachRow({
  coach,
  services,
}: {
  readonly coach: AdminCoach;
  readonly services: AdminDictionary["services"];
}) {
  const text = services.coaches;
  const days = new Set(coach.hours.map((window) => window.weekday)).size;
  return (
    <li className={styles.row}>
      <span className={styles.main}>
        <Link
          href={serviceCoachPath(coach.id)}
          prefetch={false}
          className={styles.name}
          aria-label={fill(text.openLabel, { name: coach.name.ar })}
        >
          {coach.name.ar}
        </Link>
        <span className={styles.note}>{services.categories[coach.category]}</span>
        <span className={styles.note}>
          {days === 0 ? text.noHours : fill(text.hoursCount, { count: formatNumber(days) })}
        </span>
      </span>
      <Badge tone={coach.active ? "success" : "neutral"}>
        {coach.active ? text.active : text.inactive}
      </Badge>
    </li>
  );
}

/** مدربو الخدمات (القرار 179). */
export default async function ServiceCoachesPage() {
  const { staff } = await requireStaff("services.read");
  requireServices();
  const coaches = await listServiceCoaches(getDb(), staff.clubId);
  const { services } = getAdminDictionary();
  const text = services.coaches;
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        {hasPermission(staff.role, "services.manage") ? (
          <ButtonLink href={SERVICE_ROUTES.coachesNew} variant="primary">
            {text.add}
          </ButtonLink>
        ) : null}
      </PageHeader>
      {coaches.length === 0 ? (
        <EmptyState icon="members" title={text.empty} description={text.emptyLead} />
      ) : (
        <Card>
          <ul className={styles.list}>
            {coaches.map((coach) => (
              <CoachRow key={coach.id} coach={coach} services={services} />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
