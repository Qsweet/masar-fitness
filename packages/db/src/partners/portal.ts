import { createHash, timingSafeEqual } from "node:crypto";
import type { Db } from "../client";

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export interface AuthenticatedPartner {
  readonly id: string;
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
}

/** يتحقق من دخول الشريك لبوابة الشركاء عبر `slug` ورمز `PIN` بمقارنة ثابتة الزمن. */
export async function authenticatePartnerByPin(
  db: Db,
  clubId: string,
  slug: string,
  rawPin: string,
): Promise<AuthenticatedPartner | null> {
  const partner = await db.partner.findUnique({
    where: { clubId_slug: { clubId, slug: slug.trim().toLowerCase() } },
    select: {
      id: true,
      slug: true,
      nameAr: true,
      nameEn: true,
      active: true,
      portalPinDigest: true,
    },
  });
  if (!partner?.active || partner.portalPinDigest === null) {
    return null;
  }
  const actual = Buffer.from(sha256Hex(rawPin.trim()), "hex");
  const expected = Buffer.from(partner.portalPinDigest, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  return { id: partner.id, slug: partner.slug, nameAr: partner.nameAr, nameEn: partner.nameEn };
}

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
