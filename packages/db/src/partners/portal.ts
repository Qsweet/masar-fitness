import type { Db } from "../client";

export interface PartnerRedemptionLogRow {
  readonly id: string;
  readonly codeIssued: string | null;
  readonly offerTitleAr: string;
  readonly offerTitleEn: string;
  readonly reportedOrderMinor: number;
  readonly redeemedAt: Date;
}

const DEFAULT_LOG_LIMIT = 20;

/** يقرأ آخر الاستفادات المؤكدة لشريك محدد لعرضها في بوابة الشركاء (`/partner`). */
export async function listPartnerRedemptions(
  db: Db,
  partnerId: string,
  limit: number = DEFAULT_LOG_LIMIT,
): Promise<PartnerRedemptionLogRow[]> {
  const rows = await db.partnerRedemption.findMany({
    where: { offer: { partnerId }, status: "redeemed" },
    orderBy: [{ redeemedAt: "desc" }],
    take: limit,
    select: {
      id: true,
      codeIssued: true,
      reportedOrderMinor: true,
      redeemedAt: true,
      claimedAt: true,
      offer: { select: { titleAr: true, titleEn: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    codeIssued: row.codeIssued,
    offerTitleAr: row.offer.titleAr,
    offerTitleEn: row.offer.titleEn,
    reportedOrderMinor: row.reportedOrderMinor ?? 0,
    redeemedAt: row.redeemedAt ?? row.claimedAt,
  }));
}
