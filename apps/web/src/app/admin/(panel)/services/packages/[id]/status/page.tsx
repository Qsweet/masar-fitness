import { getServicePackage } from "@masar/db";
import { decideProductStatus, isProductStatusAction } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/admin-form";
import { Alert, Card, PageHeader, uiStyles } from "@/components/admin/ui/kit";
import { servicePackagePath } from "@/config/admin-services";
import { getAdminDictionary } from "@/i18n/admin";
import { setServicePackageStatusAction } from "@/server/admin/actions/services-packages";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { offerLine } from "@/server/admin/services/package-view";
import { getDb } from "@/server/db";
import { requireServices } from "@/server/services/flag";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().services.crumbs.packageStatus };
}

/** تأكيد عرض باقة للبيع أو إخفائها أو أرشفتها، بعواقبه مكتوبة قبل الزر (القرار 179). */
export default async function ServicePackageStatusPage(
  props: PageProps<"/admin/services/packages/[id]/status">,
) {
  const { staff } = await requireStaff("catalog.publish");
  requireServices();
  const [{ id }, { to }] = await Promise.all([props.params, props.searchParams]);
  const row = isUuid(id) ? await getServicePackage(getDb(), staff.clubId, id, new Date()) : null;
  if (row === null || !isProductStatusAction(to)) {
    notFound();
  }
  const { services, errors } = getAdminDictionary();
  const text = services.packages;
  const decision = decideProductStatus(row.status, to);
  const available = decision.ok && !decision.value.replay;
  return (
    <>
      <PageHeader
        back={{ href: servicePackagePath(row.id), label: row.name.ar }}
        title={text.statusTitle[to]}
      />
      {available ? (
        <Card title={row.name.ar} narrow>
          <p data-testid="package-offer">{offerLine(row, text)}</p>
          <ul className={uiStyles.consequences}>
            {text.consequences[to].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <AdminForm
            action={setServicePackageStatusAction}
            labels={{ submit: text.actions[to], errors }}
            variant={to === "publish" ? "primary" : "danger"}
          >
            <input type="hidden" name="productId" value={row.id} />
            <input type="hidden" name="lockToken" value={row.lockToken} />
            <input type="hidden" name="action" value={to} />
          </AdminForm>
        </Card>
      ) : (
        <Alert tone="warning">{text.statusUnavailable}</Alert>
      )}
    </>
  );
}
