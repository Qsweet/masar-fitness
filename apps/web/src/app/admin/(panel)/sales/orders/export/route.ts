import { buildCsvDocument, csvAttachmentResponse } from "@/server/admin/csv";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

const MAX_EXPORT_ROWS = 1_000;
const HALALA_PER_SAR = 100;
const DECIMAL_PLACES = 2;

/** تصدير مالي مدقّق للطلبات بصيغة CSV (بلا أرقام جوال خام امتثالًا لـ PDPL) مع تسجيل في `audit_log`. */
export async function GET(): Promise<Response> {
  const { staff } = await requireStaff("orders.read");
  const db = getDb();
  const orders = await db.order.findMany({
    where: { clubId: staff.clubId },
    orderBy: { createdAt: "desc" },
    take: MAX_EXPORT_ROWS,
    select: {
      reference: true,
      status: true,
      totalMinor: true,
      currency: true,
      createdAt: true,
      paidAt: true,
    },
  });
  await db.auditLog.create({
    data: {
      clubId: staff.clubId,
      entityType: "order",
      entityId: staff.clubId,
      action: "orders.exported_csv",
      actor: `staff:${staff.id}`,
      data: { rowCount: orders.length },
      createdAt: new Date(),
    },
  });
  const csv = buildCsvDocument(
    ["Reference", "Status", "Total", "Currency", "CreatedAt", "PaidAt"],
    orders.map((o) => [
      o.reference,
      o.status,
      (o.totalMinor / HALALA_PER_SAR).toFixed(DECIMAL_PLACES),
      o.currency,
      o.createdAt.toISOString(),
      o.paidAt?.toISOString() ?? "",
    ]),
  );
  return csvAttachmentResponse("masar-orders-report.csv", csv);
}
