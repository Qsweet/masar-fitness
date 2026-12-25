import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, hasActiveStoreOffer, listActiveStoreOffers, type Db } from "../index";
import { createTestClub, resetCommerceTables, testDatabaseUrl } from "../test-support";

const NOW = new Date("2026-12-25T09:00:00.000Z");
const DAY_MS = 86_400_000;
const YESTERDAY = new Date(NOW.getTime() - DAY_MS);
const TOMORROW = new Date(NOW.getTime() + DAY_MS);

let db: Db;
let clubId: string;
let otherClubId: string;

async function clearPartnerRows(): Promise<void> {
  await db.$executeRaw`TRUNCATE partner_sessions, partner_redemptions, partner_code_pool, partner_offers, partners`;
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await clearPartnerRows();
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  otherClubId = await createTestClub(db);
});

beforeEach(clearPartnerRows);

afterAll(async () => {
  await clearPartnerRows();
  await resetCommerceTables(db);
  await db.$disconnect();
});

interface OfferShape {
  club?: string;
  partnerActive?: boolean;
  active?: boolean;
  startsAt?: Date;
  endsAt?: Date | null;
}

async function createOffer(shape: OfferShape = {}): Promise<void> {
  const partner = await db.partner.create({
    data: {
      clubId: shape.club ?? clubId,
      slug: `store-${randomUUID()}`,
      nameAr: "شريك",
      nameEn: "Partner",
      category: "coffee",
      active: shape.partnerActive ?? true,
    },
  });
  await db.partnerOffer.create({
    data: {
      partnerId: partner.id,
      titleAr: "عرض",
      titleEn: "Offer",
      subtitleAr: "وصف",
      subtitleEn: "Summary",
      benefitKind: "free_item",
      benefitLabelAr: "هدية",
      benefitLabelEn: "Gift",
      redemptionMode: "shared_code",
      active: shape.active ?? true,
      startsAt: shape.startsAt ?? YESTERDAY,
      endsAt: shape.endsAt ?? null,
    },
  });
}

/** السؤالان يقرآن بشرط واحد: رابط المتجر يظهر حين في صفحته عرض، ولا يظهر حين هي فارغة. */
async function expectBoth(open: boolean): Promise<void> {
  expect(await hasActiveStoreOffer(db, clubId, NOW)).toBe(open);
  expect((await listActiveStoreOffers(db, clubId, NOW)).length > 0).toBe(open);
}

describe("hasActiveStoreOffer", () => {
  it("بلا عروض: المتجر مغلق", async () => {
    await expectBoth(false);
  });

  it("عرض مفعّل وسارٍ يفتحه، بنهاية مفتوحة أو لاحقة", async () => {
    await createOffer({ endsAt: TOMORROW });
    await expectBoth(true);
    await clearPartnerRows();
    await createOffer();
    await expectBoth(true);
  });

  it("لا يفتحه عرض موقوف، ولا شريك موقوف، ولا عرض لم يبدأ أو انتهى، ولا عرض نادٍ آخر", async () => {
    await createOffer({ active: false });
    await createOffer({ partnerActive: false });
    await createOffer({ startsAt: TOMORROW });
    await createOffer({ endsAt: YESTERDAY });
    await createOffer({ club: otherClubId });
    await expectBoth(false);
  });
});
