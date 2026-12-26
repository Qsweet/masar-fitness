import { randomUUID } from "node:crypto";
import { isServiceCategory, SERVICE_CATEGORIES } from "@masar/domain";
import type { Metadata } from "next";
import { PackageForm } from "@/components/admin/services/package-form";
import { PageHeader, Tabs } from "@/components/admin/ui/kit";
import { SERVICE_ROUTES } from "@/config/admin-services";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.packages.newTitle };
}

/** باقة جديدة: الخدمة أولًا، ثم حقول فارغة كلها (القرار 179). */
export default async function NewServicePackagePage(
  props: PageProps<"/admin/services/packages/new">,
) {
  await requireStaff("catalog.write");
  requireServices();
  const { service } = await props.searchParams;
  const category = isServiceCategory(service) ? service : null;
  const { services, errors } = getAdminDictionary();
  const text = services.packages;
  return (
    <>
      <PageHeader
        back={{ href: SERVICE_ROUTES.packages, label: text.title }}
        title={text.newTitle}
        description={category === null ? text.pickCategory : text.newLead}
      />
      <Tabs
        label={text.pickCategory}
        current={category ?? ""}
        tabs={SERVICE_CATEGORIES.map((id) => ({
          id,
          label: services.categories[id],
          href: `${SERVICE_ROUTES.packagesNew}?service=${id}`,
        }))}
      />
      {category === null ? null : (
        <PackageForm
          key={category}
          lockToken={null}
          productId={randomUUID()}
          category={category}
          values={{}}
          text={text}
          errors={errors}
        />
      )}
    </>
  );
}
