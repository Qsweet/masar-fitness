import type { ServiceSaleGap } from "@masar/domain";
import type { Metadata } from "next";
import styles from "@/components/admin/services/services.module.css";
import { Badge, ButtonLink, Card, PageHeader, uiStyles } from "@/components/admin/ui/kit";
import { contentSettingPath } from "@/config/admin";
import { SERVICE_ROUTES, servicePackagePath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import {
  loadServicesOverview,
  type PackageReadiness,
  type ServiceOverview,
} from "@/server/admin/services/overview";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.overview.title };
}

type Text = AdminDictionary["services"]["overview"];

/** أين يُكمَل كل ناقص. */
function fixPath(gap: ServiceSaleGap, packageId: string): string {
  const paths: Readonly<Record<ServiceSaleGap, string>> = {
    price: servicePackagePath(packageId),
    package: servicePackagePath(packageId),
    session_length: servicePackagePath(packageId),
    validity: servicePackagePath(packageId),
    terms: contentSettingPath("legal.terms"),
    active_coach: SERVICE_ROUTES.coaches,
    bookable_capacity: SERVICE_ROUTES.schedule,
    rehab_licence: SERVICE_ROUTES.settings,
  };
  return paths[gap];
}

function PackageGaps({ row, text }: { readonly row: PackageReadiness; readonly text: Text }) {
  if (row.gaps.length === 0) {
    return <p className={styles.note}>{fill(text.packageReady, { name: row.name })}</p>;
  }
  return (
    <div>
      <p>{fill(text.packageMissing, { name: row.name })}</p>
      <ul className={uiStyles.consequences}>
        {row.gaps.map((gap) => (
          <li key={gap}>
            {text.gaps[gap]}{" "}
            <ButtonLink href={fixPath(gap, row.id)} variant="ghost" size="small">
              {text.fix[gap]}
            </ButtonLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ServiceCard({
  service,
  services,
}: {
  readonly service: ServiceOverview;
  readonly services: AdminDictionary["services"];
}) {
  const text = services.overview;
  const counts = {
    packages: formatNumber(service.published.length),
    coaches: formatNumber(service.activeCoaches),
  };
  return (
    <Card
      title={services.categories[service.category]}
      description={fill(text.counts, counts)}
      badge={
        <Badge tone={service.onSale ? "success" : "neutral"}>
          {service.onSale ? text.onSale : text.notOnSale}
        </Badge>
      }
    >
      {service.published.length > 0 ? (
        <div className={styles.stack}>
          {service.published.map((row) => (
            <PackageGaps key={row.id} row={row} text={text} />
          ))}
        </div>
      ) : (
        <p className={styles.note}>
          {service.total === 0 ? text.noPackages : text.noPublished}{" "}
          <ButtonLink href={SERVICE_ROUTES.packages} variant="ghost" size="small">
            {text.fix.price}
          </ButtonLink>
        </p>
      )}
    </Card>
  );
}

/** نظرة على الخدمات: هل تُباع، وما الذي ينقصها بكلام بسيط (القرار 179). */
export default async function ServicesOverviewPage() {
  const { staff } = await requireStaff("services.read");
  requireServices();
  const overview = await loadServicesOverview(staff.clubId);
  const { services } = getAdminDictionary();
  return (
    <>
      <PageHeader title={services.overview.title} description={services.overview.lead} />
      <div className={styles.stack}>
        {overview.map((service) => (
          <ServiceCard key={service.category} service={service} services={services} />
        ))}
      </div>
    </>
  );
}
