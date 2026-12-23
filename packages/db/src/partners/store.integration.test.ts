import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "../client";
import { createTestClub } from "../test-support/commerce-fixtures";
import { claimPartnerOffer, redeemPartnerVoucher } from "./store";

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
const KEY_BYTES = 32;
const VOUCHER_KEY = new Uint8Array(KEY_BYTES).fill(7);
const OTHER_KEY = new Uint8Array(KEY_BYTES).fill(9);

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

interface OfferWindow {
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}
/** نافذة مفتوحة منذ الأزل: لا تتوقف الاختبارات على فرق أجزاء الثانية بين الساعتين. */
const OPEN_WINDOW: OfferWindow = { startsAt: new Date(0), endsAt: null };

async function createOffer(
  mode: string,
  maxRedemptions: number | null,
  window: OfferWindow = OPEN_WINDOW,
): Promise<string> {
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
      ...window,
    },
    select: { id: true },
  });
  return offer.id;
}

function claimAll(offerId: string) {
  return Promise.all(
    customerIds.map((customerId) =>
      claimPartnerOffer(db, { offerId, customerId, periodKey: PERIOD, voucherKey: VOUCHER_KEY }),
    ),
  );
}

/** حقول المطالبة الثابتة في هذا الملف. */
const claim = (offerId: string) => ({ offerId, periodKey: PERIOD, voucherKey: VOUCHER_KEY });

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
        claimPartnerOffer(db, { offerId, customerId, periodKey: PERIOD, voucherKey: VOUCHER_KEY }),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results.filter((result) => result.ok && !result.value.replayed)).toHaveLength(1);
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(1);
  });

  it("من أخذ استفادته يسترجعها بعد بلوغ السقف", async () => {
    const offerId = await createOffer("shared_code", 1);
    const [first = "", second = ""] = customerIds;
    const claimed = await claimPartnerOffer(db, {
      offerId,
      customerId: first,
      periodKey: PERIOD,
      voucherKey: VOUCHER_KEY,
    });
    expect(claimed.ok).toBe(true);
    const refused = await claimPartnerOffer(db, {
      offerId,
      customerId: second,
      periodKey: PERIOD,
      voucherKey: VOUCHER_KEY,
    });
    expect(refused.ok).toBe(false);
    const replay = await claimPartnerOffer(db, {
      offerId,
      customerId: first,
      periodKey: PERIOD,
      voucherKey: VOUCHER_KEY,
    });
    expect(replay.ok && replay.value.replayed).toBe(true);
  });

  it("شريك موقوف وعرضه مفعّل: لا كود جديد، ومن أخذ استفادته يسترجعها (EA-020)", async () => {
    const offerId = await createOffer("shared_code", null);
    const [first = "", second = ""] = customerIds;
    await claimPartnerOffer(db, { ...claim(offerId), customerId: first });
    await db.partner.update({ where: { id: partnerId }, data: { active: false } });
    try {
      const refused = await claimPartnerOffer(db, { ...claim(offerId), customerId: second });
      expect(refused.ok ? null : refused.error.reason).toBe("partner_offer.unavailable");
      const replay = await claimPartnerOffer(db, { ...claim(offerId), customerId: first });
      expect(replay.ok && replay.value.replayed).toBe(true);
    } finally {
      await db.partner.update({ where: { id: partnerId }, data: { active: true } });
    }
  });

  it("عرض موقوف أو غير موجود مرفوض", async () => {
    const offerId = await createOffer("shared_code", null);
    await db.partnerOffer.update({ where: { id: offerId }, data: { active: false } });
    const [customerId = ""] = customerIds;
    const paused = await claimPartnerOffer(db, {
      offerId,
      customerId,
      periodKey: PERIOD,
      voucherKey: VOUCHER_KEY,
    });
    expect(paused.ok ? null : paused.error.reason).toBe("partner_offer.unavailable");
    const missing = await claimPartnerOffer(db, {
      offerId: randomUUID(),
      customerId,
      periodKey: PERIOD,
      voucherKey: VOUCHER_KEY,
    });
    expect(missing.ok ? null : missing.error.reason).toBe("partner_offer.unavailable");
  });
});

describe("قسيمة QR عند إعادة الطلب", () => {
  const claim = (offerId: string, customerId: string, voucherKey: Uint8Array | null) =>
    claimPartnerOffer(db, { offerId, customerId, periodKey: PERIOD, voucherKey });
  const tokenOf = (result: Awaited<ReturnType<typeof claim>>) =>
    result.ok ? result.value.qrToken : null;

  it("ترجع الرمز نفسه، وتُصرف مرة واحدة، وبعد الصرف لا يُعاد الرمز", async () => {
    const offerId = await createOffer("qr_voucher", 1);
    const [customerId = "", other = ""] = customerIds;
    const token = tokenOf(await claim(offerId, customerId, VOUCHER_KEY));
    expect(token).toMatch(/^MASAR-PERK-[A-Za-z0-9_-]{32}$/);
    const again = await claim(offerId, customerId, VOUCHER_KEY);
    expect(again).toMatchObject({
      ok: true,
      value: { qrToken: token, status: "claimed", replayed: true },
    });
    expect(tokenOf(await claim(offerId, other, VOUCHER_KEY))).toBeNull();
    expect((await redeemPartnerVoucher(db, partnerId, token ?? "", 5_000)).ok).toBe(true);
    expect((await redeemPartnerVoucher(db, partnerId, token ?? "", 5_000)).ok).toBe(false);
    expect(await claim(offerId, customerId, VOUCHER_KEY)).toMatchObject({
      ok: true,
      value: { qrToken: null, status: "redeemed", replayed: true },
    });
  });

  it("لكل عضو رمزه: لا يتشارك عضوان رمزًا", async () => {
    const offerId = await createOffer("qr_voucher", null);
    const results = await Promise.all(
      customerIds.map((customerId) => claim(offerId, customerId, VOUCHER_KEY)),
    );
    expect(new Set(results.map(tokenOf)).size).toBe(PARALLEL_CLAIMS);
  });

  it("تبدّل المفتاح لا يلغي القسيمة: لا يُعرض رمز خاطئ، والرمز الذي عند العميل يُصرف", async () => {
    const offerId = await createOffer("qr_voucher", null);
    const [customerId = ""] = customerIds;
    const token = tokenOf(await claim(offerId, customerId, VOUCHER_KEY));
    expect(await claim(offerId, customerId, OTHER_KEY)).toMatchObject({
      ok: true,
      value: { qrToken: null, status: "claimed", replayed: true },
    });
    expect((await redeemPartnerVoucher(db, partnerId, token ?? "", null)).ok).toBe(true);
  });

  it("بلا مفتاح لا تصدر قسيمة QR ولا تُستهلك حصة", async () => {
    const offerId = await createOffer("qr_voucher", null);
    const [customerId = ""] = customerIds;
    const result = await claim(offerId, customerId, null);
    expect(result.ok ? null : result.error.reason).toBe("partner_offer.unavailable");
    expect(await db.partnerRedemption.count({ where: { offerId } })).toBe(0);
  });
});

describe("من يستحق المطالبة", () => {
  it("شريك موقوف: لا استفادة جديدة، والصادرة قبله تُسترجع", async () => {
    const offerId = await createOffer("shared_code", null);
    const [first = "", second = ""] = customerIds;
    const input = { offerId, periodKey: PERIOD, voucherKey: VOUCHER_KEY };
    expect((await claimPartnerOffer(db, { ...input, customerId: first })).ok).toBe(true);
    await db.partner.update({ where: { id: partnerId }, data: { active: false } });
    try {
      const refused = await claimPartnerOffer(db, { ...input, customerId: second });
      expect(refused.ok ? null : refused.error.reason).toBe("partner_offer.unavailable");
      expect((await claimPartnerOffer(db, { ...input, customerId: first })).ok).toBe(true);
    } finally {
      await db.partner.update({ where: { id: partnerId }, data: { active: true } });
    }
  });

  it("عميل نادٍ آخر مرفوض", async () => {
    const offerId = await createOffer("shared_code", null);
    const outsider = await db.customer.create({
      data: { clubId: await createTestClub(db), phoneE164: "+966511199999" },
      select: { id: true },
    });
    const refused = await claimPartnerOffer(db, {
      offerId,
      customerId: outsider.id,
      periodKey: PERIOD,
      voucherKey: VOUCHER_KEY,
    });
    expect(refused.ok ? null : refused.error.reason).toBe("partner_offer.unavailable");
  });
});

describe("نافذة العرض", () => {
  const NOW = new Date("2026-12-23T09:00:00.000Z");
  const shift = (ms: number) => new Date(NOW.getTime() + ms);

  async function claimAt(window: OfferWindow, mode = "shared_code") {
    const offerId = await createOffer(mode, null, window);
    const [customerId = ""] = customerIds;
    const input = { offerId, customerId, periodKey: PERIOD, voucherKey: VOUCHER_KEY };
    const result = await claimPartnerOffer(db, { ...input, now: NOW });
    const issued = await db.partnerRedemption.count({ where: { offerId } });
    return { input, issued, reason: result.ok ? null : result.error.reason };
  }

  it("عرض انتهى أو لم يبدأ: مرفوض بلا استفادة", async () => {
    const refused = { issued: 0, reason: "partner_offer.unavailable" };
    const ended = await claimAt({ startsAt: shift(-1000), endsAt: shift(-1) }, "qr_voucher");
    expect(ended).toMatchObject(refused);
    expect(await claimAt({ startsAt: shift(1), endsAt: null })).toMatchObject(refused);
  });

  it("الحدّان داخلان في النافذة كما في صفحة المتجر، والصادرة تُسترجع بعد الانتهاء", async () => {
    const edge = await claimAt({ startsAt: NOW, endsAt: NOW });
    expect(edge).toMatchObject({ issued: 1, reason: null });
    const later = await claimPartnerOffer(db, { ...edge.input, now: shift(1) });
    expect(later).toMatchObject({ ok: true, value: { replayed: true } });
  });
});
