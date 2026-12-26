import { listServicePackages } from "@masar/db";
import { hasPermission, SERVICE_CATEGORIES } from "@masar/domain";
import type { Metadata } from "next";
import { PackageGroup } from "@/components/admin/services/package-list";
import styles from "@/components/admin/services/services.module.css";
import { PageHeader } from "@/components/admin/ui/kit";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.packages.title };
}

/** باقات الخدمات بأسعارها، كل خدمة في بطاقة (القرار 179). */
export default async function ServicePackagesPage() {
  const { staff } = await requireStaff("catalog.read");
  requireServices();
  const rows = await listServicePackages(getDb(), staff.clubId, new Date());
  const { services } = getAdminDictionary();
  const canWrite = hasPermission(staff.role, "catalog.write");
  return (
    <>
      <PageHeader title={services.packages.title} description={services.packages.lead} />
      <div className={styles.stack}>
        {SERVICE_CATEGORIES.map((category) => (
          <PackageGroup
            key={category}
            category={category}
            rows={rows.filter((row) => row.current?.terms.category === category)}
            canWrite={canWrite}
            services={services}
          />
        ))}
      </div>
    </>
  );
}
