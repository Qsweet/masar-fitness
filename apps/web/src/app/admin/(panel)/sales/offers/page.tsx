import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { ShowcaseTable } from "@/components/admin/sales/showcase-table";
import { TableCard } from "@/components/admin/ui/data-table";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { clubTimezone } from "@/server/admin/content/timezone";
import { requireStaff } from "@/server/admin/guard";
import { loadShowcaseRows } from "@/server/admin/sales/showcase-view";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.showcase.title };
}

/**
 * عروض الواجهة (القرار 116) بحالة كلٍّ الآن بالحساب الذي يقرر ظهوره في الموقع. القراءة لمن يرى العروض
 * (والمبيعات منهم)، والإضافة والتعديل لمن يملك `promotions.write`.
 */
export default async function ShowcaseOffersPage() {
  const { staff } = await requireStaff("promotions.read");
  const text = getAdminDictionary().sales.showcase;
  const now = new Date();
  const [rows, timezone] = await Promise.all([
    loadShowcaseRows(staff.clubId, now),
    clubTimezone(staff.clubId),
  ]);
  const add = hasPermission(staff.role, "promotions.write") ? (
    <ButtonLink href={ADMIN_ROUTES.showcaseNew} variant="primary">
      {text.add}
    </ButtonLink>
  ) : null;
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        {add}
      </PageHeader>
      <TableCard>
        {rows.length === 0 ? (
          <EmptyState icon="clock" title={text.empty.title} description={text.empty.lead}>
            {add}
          </EmptyState>
        ) : (
          <ShowcaseTable rows={rows} labels={text} timezone={timezone} />
        )}
      </TableCard>
    </>
  );
}
