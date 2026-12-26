import { findOrderContract, getOrderDetail } from "@masar/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, PageHeader, uiStyles } from "@/components/admin/ui/kit";
import { SignedCopy } from "@/components/contract/signed-copy";
import { orderPath } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { isUnpaid } from "@/server/contract/signed";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.orders.detail.contract };
}

/** نسخة العقد كما وقّعها العميل، لمن يقرأ الطلبات. قراءة فقط: لا تعديل على توقيع ولا على نصه. */
export default async function OrderContractPage({
  params,
}: PageProps<"/admin/sales/orders/[id]/contract">) {
  const { staff } = await requireStaff("orders.read");
  const { id } = await params;
  const detail = isUuid(id)
    ? await getOrderDetail(getDb(), staff.clubId, id, new Date())
    : undefined;
  const contract = detail === undefined ? null : await findOrderContract(getDb(), detail.order.id);
  if (detail === undefined || contract === null) {
    notFound();
  }
  const { order } = detail;
  const text = getAdminDictionary().sales.orders.detail;
  const site = defaultDictionary("ar").contract;
  return (
    <>
      <PageHeader
        back={{
          href: orderPath(order.id),
          label: fill(text.title, { reference: order.reference }),
        }}
        title={text.contract}
        description={text.contractLead}
      />
      <Card title={site.titles[contract.brand]}>
        <p>{fill(text.contractBuyer, { name: order.customerName })}</p>
        <SignedCopy
          contract={contract}
          labels={site.copy}
          reference={order.reference}
          timeZone={order.timeZone}
          locale="ar"
          signedLocale={order.locale}
          unpaid={isUnpaid(order.effectiveStatus)}
          printClass={uiStyles.button ?? ""}
        />
      </Card>
    </>
  );
}
