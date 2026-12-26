import { getServicePackage, type ServicePackageRow } from "@masar/db";
import {
  decideProductStatus,
  hasPermission,
  PRODUCT_STATUS_ACTIONS,
  type StaffRole,
} from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackageForm } from "@/components/admin/services/package-form";
import { PackageStatusBadge } from "@/components/admin/services/package-list";
import { ButtonLink, Card, Facts, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SERVICE_ROUTES, servicePackageStatusPath } from "@/config/admin-services";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatAmount } from "@/i18n/admin/format";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { packageValues } from "@/server/admin/services/package-form";
import { termsLine } from "@/server/admin/services/package-view";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.crumbs.package };
}

interface ViewProps {
  readonly row: ServicePackageRow;
  readonly role: StaffRole;
  readonly dictionary: AdminDictionary;
}

/** أزرار العرض والإخفاء والأرشفة التي تصح للباقة الآن. كل زر صفحة تأكيد. */
function SaleActions({ row, role, dictionary }: ViewProps) {
  if (!hasPermission(role, "catalog.publish")) {
    return null;
  }
  const text = dictionary.services.packages;
  const actions = PRODUCT_STATUS_ACTIONS.filter((action) => {
    const decision = decideProductStatus(row.status, action);
    return decision.ok && !decision.value.replay;
  });
  return actions.map((action) => (
    <ButtonLink
      key={action}
      href={`${servicePackageStatusPath(row.id)}?to=${action}`}
      variant={action === "publish" ? "primary" : "secondary"}
    >
      {text.actions[action]}
    </ButtonLink>
  ));
}

function PackageBody({ row, role, dictionary }: ViewProps) {
  const { services, errors } = dictionary;
  const text = services.packages;
  if (row.current !== null && hasPermission(role, "catalog.write")) {
    return (
      <PackageForm
        key={row.lockToken}
        lockToken={row.lockToken}
        productId={row.id}
        category={row.current.terms.category}
        values={packageValues(row)}
        text={text}
        errors={errors}
      />
    );
  }
  const price = row.current === null ? text.noTerms : formatAmount(row.current.price);
  return (
    <Card title={text.form.termsTitle} description={text.readOnly}>
      <Facts
        items={[
          [text.form.price, price],
          [text.form.packageKind, termsLine(row, text)],
          [text.form.summaryAr, row.summary.ar],
        ]}
      />
    </Card>
  );
}

export default async function ServicePackagePage(
  props: PageProps<"/admin/services/packages/[id]">,
) {
  const { staff } = await requireStaff("catalog.read");
  requireServices();
  const [{ id }, query] = await Promise.all([props.params, props.searchParams]);
  const row = isUuid(id) ? await getServicePackage(getDb(), staff.clubId, id, new Date()) : null;
  if (row === null) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const text = dictionary.services.packages;
  const view = { row, role: staff.role, dictionary };
  return (
    <>
      <PageHeader
        back={{ href: SERVICE_ROUTES.packages, label: text.title }}
        title={row.name.ar}
        badge={<PackageStatusBadge status={row.status} text={text} />}
      >
        <SaleActions {...view} />
      </PageHeader>
      <Notice text={noticeText(query.done, dictionary)} />
      <PackageBody {...view} />
    </>
  );
}
