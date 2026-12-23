import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "../client";
import { createTestClub } from "../test-support/commerce-fixtures";
import { claimPartnerOffer } from "./store";

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
  throw new Error(
    "اختبارات التكامل تحتاج DATABASE_URL لقاعدة اختبار مُرحَّلة (انظر docs/TESTING.md)",
  );
}

const PERIOD = "2026-12";
const PARALLEL_CLAIMS = 20;
const CAP = 3;
const SUFFIX_LENGTH = 8;

let db: Db;
let clubId: string;
// فارغ حتى ينجح الإنشاء: التنظيف لا يعمل بمعرّف غائب (شرط غائب في Prisma يطابق كل الصفوف)
let partnerId = "";
let customerIds: string[];

beforeAll(async () => {
  db = createDb(url);
  clubId = await createTestClub(db);
  const suffix = randomUUID().slice(0, SUFFIX_LENGTH);
  const partner = await db.partner.create({
    data: {
      clubId,
      slug: `cap-${suffix}`,
      nameAr: "شريك اختبار",
      nameEn: "Test partner",
      category: "coffee",
    },
    select: { id: true },
  });
  partnerId = partner.id;
  await db.customer.createMany({
    data: Array.from({ length: PARALLEL_CLAIMS }, (_, index) => ({
      clubId,
      phoneE164: `+9665111${String(index).padStart(5, "0")}`,
    })),
  });
  const customers = await db.customer.findMany({ where: { clubId }, select: { id: true } });
  customerIds = customers.map((customer) => customer.id);
});

afterAll(async () => {
  // تنظيف ما أنشأه هذا الملف وحده بترتيب المفاتيح الأجنبية
  if (partnerId !== "") {
    await db.partnerRedemption.deleteMany({ where: { offer: { partnerId } } });
    await db.partnerCodePool.deleteMany({ where: { offer: { partnerId } } });
    await db.partnerOffer.deleteMany({ where: { partnerId } });
    await db.partner.delete({ where: { id: partnerId } });
  }
  // صفوف العملاء لا تُحذف (محفّز customer_delete_forbidden)، فيبقون مع ناديهم الاختباري إلى أن
  // يفرّغهم resetCommerceTables في قاعدة الاختبار المشتركة (TRUNCATE ثم حذف أندية الاختبار).
  await db.$disconnect();
});

async function createOffer(mode: string, maxRedemptions: number | null): Promise<string> {
  const offer = await db.partnerOffer.create({
    data: {
      partnerId,
      titleAr: "عرض اختبار",
      titleEn: "Test offer",
      subtitleAr: "وصف",
      subtitleEn: "Summary",
      benefitKind: "percentage_discount",
      benefitLabelAr: "خصم",
      benefitLabelEn: "Discount",
      redemptionMode: mode,
      sharedCode: mode === "shared_code" ? "MASAR-TEST" : null,
      maxRedemptions,
    },
    select: { id: true },
  });
  return offer.id;
}

function claimAll(offerId: string) {
  return Promise.all(
    customerIds.map((customerId) =>
      claimPartnerOffer(db, { offerId, customerId, periodKey: PERIOD }),
    ),
  );
}

describe("السقف الكلي لعرض الشريك تحت التزامن", () => {
  it("20 مطالبة متوازية بسقف 3 تصدر 3 بالضبط والباقي مرفوض بسبب السقف", async () => {
    const offerId = await createOffer("qr_voucher", CAP);
    const results = await claimAll(offerId);
    const issued = results.filter((result) => result.ok);
    expect(issued).toHaveLength(CAP);
    const refusals = results.flatMap((result) => (result.ok ? [] : [result.error.reason]));
    expect(refusals).toEqual(
      Array.from({ length: PARALLEL_CLAIMS - CAP }, () => "partner_offer.redemptions_exhausted"),
    );
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(CAP);
  });

  it("سقف 1 مع كود مشترك: استفادة واحدة فقط", async () => {
    const offerId = await createOffer("shared_code", 1);
    const results = await claimAll(offerId);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(1);
  });

  it("بلا سقف: كل عضو يأخذ استفادته", async () => {
    const offerId = await createOffer("shared_code", null);
    const results = await claimAll(offerId);
    expect(results.filter((result) => result.ok)).toHaveLength(PARALLEL_CLAIMS);
  });

  it("إعادة الطلب المتزامنة للعضو نفسه ترجع استفادة واحدة ولا تستهلك السقف مرتين", async () => {
    const offerId = await createOffer("shared_code", CAP);
    const [customerId = ""] = customerIds;
    const results = await Promise.all(
      Array.from({ length: PARALLEL_CLAIMS }, () =>
        claimPartnerOffer(db, { offerId, customerId, periodKey: PERIOD }),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.filter((result) => result.ok && !result.value.replayed)).toHaveLength(1);
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(1);
  });

  it("من أخذ استفادته يسترجعها بعد بلوغ السقف", async () => {
    const offerId = await createOffer("shared_code", 1);
    const [first = "", second = ""] = customerIds;
    const claimed = await claimPartnerOffer(db, { offerId, customerId: first, periodKey: PERIOD });
    expect(claimed.ok).toBe(true);
    const refused = await claimPartnerOffer(db, { offerId, customerId: second, periodKey: PERIOD });
    expect(refused.ok).toBe(false);
    const replay = await claimPartnerOffer(db, { offerId, customerId: first, periodKey: PERIOD });
    expect(replay.ok && replay.value.replayed).toBe(true);
  });

  it("شريك موقوف وعرضه مفعّل: لا كود جديد، ومن أخذ استفادته يسترجعها (EA-020)", async () => {
    const offerId = await createOffer("shared_code", null);
    const [first = "", second = ""] = customerIds;
    await claimPartnerOffer(db, { offerId, customerId: first, periodKey: PERIOD });
    await db.partner.update({ where: { id: partnerId }, data: { active: false } });
    try {
      const refused = await claimPartnerOffer(db, {
        ...{ offerId, periodKey: PERIOD },
        customerId: second,
      });
      expect(refused.ok ? null : refused.error.reason).toBe("partner_offer.unavailable");
      const replay = await claimPartnerOffer(db, { offerId, customerId: first, periodKey: PERIOD });
      expect(replay.ok && replay.value.replayed).toBe(true);
    } finally {
      await db.partner.update({ where: { id: partnerId }, data: { active: true } });
    }
  });

  it("عرض موقوف أو غير موجود مرفوض", async () => {
    const offerId = await createOffer("shared_code", null);
    await db.partnerOffer.update({ where: { id: offerId }, data: { active: false } });
    const [customerId = ""] = customerIds;
    const paused = await claimPartnerOffer(db, { offerId, customerId, periodKey: PERIOD });
    expect(paused.ok ? null : paused.error.reason).toBe("partner_offer.unavailable");
    const missing = await claimPartnerOffer(db, {
      offerId: randomUUID(),
      customerId,
      periodKey: PERIOD,
    });
    expect(missing.ok ? null : missing.error.reason).toBe("partner_offer.unavailable");
  });
});
