import { listAdminPartners } from "@masar/db";
import { buildCsvDocument, csvAttachmentResponse } from "@/server/admin/csv";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

const HALALA_PER_SAR = 100;
const DECIMAL_PLACES = 2;

/** تصدير تسوية الشركاء والمبيعات (GMV) بصيغة CSV مع تسجيل إلزامي في `audit_log`. */
export async function GET(): Promise<Response> {
  const { staff } = await requireStaff("promotions.read");
  const db = getDb();
  const partners = await listAdminPartners(db, staff.clubId);
  const rows = partners.flatMap((p) =>
    p.offers.map((o) => [
      p.nameAr,
      p.slug,
      p.cityAr,
      p.commissionBps,
      o.titleAr,
      o.redemptionMode,
      o.availableCodesCount,
      o.totalClaimsCount,
      o.redeemedCount,
      (o.gmvMinor / HALALA_PER_SAR).toFixed(DECIMAL_PLACES),
    ]),
  );
  await db.auditLog.create({
    data: {
      clubId: staff.clubId,
      entityType: "partner",
      entityId: staff.clubId,
      action: "partners.exported_csv",
      actor: `staff:${staff.id}`,
      data: { partnerCount: partners.length, offerRows: rows.length },
      createdAt: new Date(),
    },
  });
  const csv = buildCsvDocument(
    [
      "Partner",
      "Slug",
      "City",
      "CommissionBps",
      "Offer",
      "Mode",
      "AvailableCodes",
      "TotalClaims",
      "Redeemed",
      "GMV_SAR",
    ],
    rows,
  );
  return csvAttachmentResponse("masar-partners-gmv.csv", csv);
}
