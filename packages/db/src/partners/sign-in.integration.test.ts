import { createHash, randomUUID } from "node:crypto";
import { PARTNER_PIN_MIN_LENGTH } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "../client";
import { consumeRateLimit } from "../rate-limit/counters";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "../test-support";
import { createAdminPartner, listAdminPartners, toggleAdminPartnerActive } from "./admin";
import { UNKNOWN_PARTNER_ID } from "./audit";
import { clearPartnerSignInLock, setPartnerPortalPin } from "./portal-access";
import { isPartnerSessionLive, revokePartnerSession } from "./sessions";
import { signInPartner, type PartnerSignInInput } from "./sign-in";

/** دخول الشريك على قاعدة حقيقية (EA-009): ترقية البصمة، والجلسات، والتدقيق. رموز اصطناعية. */
const NOW = new Date("2026-12-26T09:00:00Z");
const EXPIRES = new Date("2026-12-26T21:00:00Z");
const AFTER_EXPIRY = new Date("2026-12-26T21:00:01Z");
const SHORT_PIN = "482913";
const LONG_PIN = "93751846";
const IP = "203.0.113.7";

let db: Db;
let clubId = "";
let staffId = "";

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  staffId = (await createTestStaff(db, clubId)).id;
});

afterAll(async () => {
  if (clubId !== "") {
    await db.partner.deleteMany({ where: { clubId } });
    await resetCommerceTables(db);
  }
  await db.$disconnect();
});

function legacyDigest(pin: string): string {
  return createHash("sha256").update(pin).digest("hex");
}

/** شريك كما كتبه الكود القديم: بصمة SHA-256 بلا ملح، ولا شيء في الأعمدة الجديدة. */
async function legacyPartner(pin: string): Promise<{ id: string; slug: string }> {
  return db.partner.create({
    data: {
      clubId,
      slug: `legacy-${randomUUID()}`,
      nameAr: "شريك",
      nameEn: "Partner",
      category: "coffee",
      portalPinDigest: legacyDigest(pin),
    },
    select: { id: true, slug: true },
  });
}

function createPartner(pin: string | null) {
  return createAdminPartner(db, {
    clubId,
    actorStaffId: staffId,
    slug: `partner-${randomUUID()}`,
    nameAr: "شريك",
    nameEn: "Partner",
    category: "coffee",
    cityAr: "بريدة",
    cityEn: "Buraydah",
    portalPin: pin,
  });
}

function signIn(slug: string, pin: string, overrides: Partial<PartnerSignInInput> = {}) {
  return signInPartner(db, {
    clubId,
    slug,
    pin,
    ip: IP,
    now: NOW,
    sessionExpiresAt: EXPIRES,
    locksOnFailure: false,
    ...overrides,
  });
}

async function sessionFor(slug: string, pin: string): Promise<string> {
  const result = await signIn(slug, pin);
  if (result === null) throw new Error("sign-in refused");
  return result.sessionId;
}

function auditOf(entityId: string) {
  return db.auditLog.findMany({ where: { entityId }, orderBy: { id: "asc" } });
}

const change = (partnerId: string) => ({ clubId, actorStaffId: staffId, partnerId, at: NOW });

describe("ترقية بصمة PIN القديمة", () => {
  it("أول دخول ناجح يستبدلها بتجزئة مملّحة ويمحوها ويعلّم القصير، والرمز نفسه يبقى يعمل", async () => {
    const partner = await legacyPartner(SHORT_PIN);
    expect(await signIn(partner.slug, "000000")).toBeNull();
    const untouched = await db.partner.findUniqueOrThrow({ where: { id: partner.id } });
    expect(untouched.portalPinDigest).toBe(legacyDigest(SHORT_PIN));
    expect(await signIn(` ${partner.slug.toUpperCase()} `, ` ${SHORT_PIN} `)).not.toBeNull();
    const row = await db.partner.findUniqueOrThrow({ where: { id: partner.id } });
    expect(row.portalPinDigest).toBeNull();
    expect(row.portalPinHash).toMatch(/^scrypt\$N=131072,/);
    expect(row.portalPinShort).toBe(true);
    expect(await signIn(partner.slug, SHORT_PIN)).not.toBeNull();
    expect(await signIn(partner.slug, LONG_PIN)).toBeNull();
  });

  it("دخولان متزامنان بالرمز القديم ينجحان معًا", async () => {
    const partner = await legacyPartner(LONG_PIN);
    const results = await Promise.all([
      signIn(partner.slug, LONG_PIN),
      signIn(partner.slug, LONG_PIN),
    ]);
    expect(results.every((result) => result !== null)).toBe(true);
    const row = await db.partner.findUniqueOrThrow({ where: { id: partner.id } });
    expect(row.portalPinShort).toBe(false);
  });

  it("رمزان متطابقان لشريكين لا يتشابه مخزونهما", async () => {
    const [first, second] = [await createPartner(LONG_PIN), await createPartner(LONG_PIN)];
    const rows = await db.partner.findMany({ where: { id: { in: [first.id, second.id] } } });
    expect(new Set(rows.map((row) => row.portalPinHash)).size).toBe(2);
    expect(rows.every((row) => row.portalPinDigest === null)).toBe(true);
  });
});

describe("رمز جديد من اللوحة", () => {
  it("القصير مرفوض عند الإنشاء والتغيير، ولا يُكتب شيء", async () => {
    const tooShort = "1".repeat(PARTNER_PIN_MIN_LENGTH - 1);
    const before = await db.partner.count({ where: { clubId } });
    await expect(createPartner(tooShort)).rejects.toThrow();
    expect(await db.partner.count({ where: { clubId } })).toBe(before);
    const partner = await createPartner(LONG_PIN);
    await expect(
      setPartnerPortalPin(db, { ...change(partner.id), pin: tooShort }),
    ).rejects.toThrow();
    expect(await signIn(partner.slug, LONG_PIN)).not.toBeNull();
  });

  it("حالة الرمز في اللوحة: بلا، قديم، قصير، قوي", async () => {
    const none = await createPartner(null);
    const strong = await createPartner(LONG_PIN);
    const legacy = await legacyPartner(SHORT_PIN);
    const short = await legacyPartner(SHORT_PIN);
    await signIn(short.slug, SHORT_PIN);
    const states = new Map((await listAdminPartners(db, clubId)).map((p) => [p.id, p.pinState]));
    expect([none, legacy, short, strong].map(({ id }) => states.get(id))).toEqual([
      "none",
      "legacy",
      "short",
      "strong",
    ]);
  });

  it("تغيير الرمز يلغي الجلسات القائمة ويبطل القديم، ولا يمس شريك نادٍ آخر", async () => {
    const partner = await createPartner(LONG_PIN);
    const sessions = [
      await sessionFor(partner.slug, LONG_PIN),
      await sessionFor(partner.slug, LONG_PIN),
    ];
    const foreign = { ...change(partner.id), clubId: randomUUID(), pin: "55667788" };
    expect(await setPartnerPortalPin(db, foreign)).toBe(false);
    expect(await setPartnerPortalPin(db, { ...change(partner.id), pin: "55667788" })).toBe(true);
    for (const session of sessions) {
      expect(await isPartnerSessionLive(db, session, partner.id, NOW)).toBe(false);
    }
    expect(await signIn(partner.slug, LONG_PIN)).toBeNull();
    expect(await signIn(partner.slug, "55667788")).not.toBeNull();
  });

  it("دخول بالرمز القديم متزامن مع تغييره لا يترك جلسة حيّة", async () => {
    const partner = await createPartner(LONG_PIN);
    await Promise.all([
      signIn(partner.slug, LONG_PIN),
      signIn(partner.slug, LONG_PIN),
      setPartnerPortalPin(db, { ...change(partner.id), pin: "55667788" }),
      signIn(partner.slug, LONG_PIN),
    ]);
    const live = await db.partnerSession.count({
      where: { partnerId: partner.id, revokedAt: null },
    });
    expect(live).toBe(0);
  });
});

describe("إلغاء جلسة الشريك", () => {
  it("إيقاف الشريك يقطعها، وإعادة تفعيله لا تحييها", async () => {
    const partner = await createPartner(LONG_PIN);
    const session = await sessionFor(partner.slug, LONG_PIN);
    expect(await isPartnerSessionLive(db, session, partner.id, NOW)).toBe(true);
    await toggleAdminPartnerActive(db, clubId, staffId, partner.id, false);
    expect(await isPartnerSessionLive(db, session, partner.id, NOW)).toBe(false);
    expect(await signIn(partner.slug, LONG_PIN)).toBeNull();
    await toggleAdminPartnerActive(db, clubId, staffId, partner.id, true);
    expect(await isPartnerSessionLive(db, session, partner.id, NOW)).toBe(false);
  });

  it("الخروج يلغي جلسته وحدها، والمنتهية ومعرّف شريك آخر مرفوضان", async () => {
    const partner = await createPartner(LONG_PIN);
    const [left, stays] = [
      await sessionFor(partner.slug, LONG_PIN),
      await sessionFor(partner.slug, LONG_PIN),
    ];
    await revokePartnerSession(db, left, NOW);
    expect(await isPartnerSessionLive(db, left, partner.id, NOW)).toBe(false);
    expect(await isPartnerSessionLive(db, stays, partner.id, NOW)).toBe(true);
    expect(await isPartnerSessionLive(db, stays, randomUUID(), NOW)).toBe(false);
    expect(await isPartnerSessionLive(db, stays, partner.id, AFTER_EXPIRY)).toBe(false);
  });
});

describe("تدقيق الدخول وفك القفل", () => {
  it("النجاح والفشل والقفل أسطر، بلا رمز ولا بصمته", async () => {
    const partner = await createPartner(LONG_PIN);
    await signIn(partner.slug, "00000001");
    await signIn(partner.slug, "00000002", { locksOnFailure: true });
    await signIn(partner.slug, LONG_PIN);
    const rows = (await auditOf(partner.id)).slice(1);
    expect(rows.map((row) => row.action)).toEqual([
      "partner.sign_in_failed",
      "partner.sign_in_failed",
      "partner.sign_in_locked",
      "partner.signed_in",
    ]);
    expect(rows[0]?.data).toEqual({ ip: IP, reason: "bad_pin" });
    const text = JSON.stringify(rows);
    for (const secret of [LONG_PIN, "00000001", legacyDigest(LONG_PIN), "scrypt$"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("معرّف غير موجود: سطر فشل بلا ما كُتب", async () => {
    const slug = `ghost-${randomUUID()}`;
    expect(await signIn(slug, LONG_PIN)).toBeNull();
    const rows = await auditOf(UNKNOWN_PARTNER_ID);
    expect(rows.at(-1)?.data).toEqual({ ip: IP, reason: "unknown_partner" });
    expect(JSON.stringify(rows)).not.toContain(slug);
  });

  it("فك القفل يمحو عدّاد هذا الشريك ويُدقَّق، ومعرّف نادٍ آخر لا يفك شيئًا", async () => {
    const partner = await createPartner(LONG_PIN);
    const key = { scope: "test.partner-lock", subjectHash: legacyDigest(partner.slug) };
    const rule = { limit: 1, windowMs: 60_000 };
    await consumeRateLimit(db, key, rule, NOW);
    expect(await consumeRateLimit(db, key, rule, NOW)).toBeNull();
    const foreign = { ...change(partner.id), clubId: randomUUID() };
    expect(await clearPartnerSignInLock(db, foreign, () => [key])).toBe(false);
    expect(await consumeRateLimit(db, key, rule, NOW)).toBeNull();
    const seen: string[] = [];
    const counters = (slug: string) => {
      seen.push(slug);
      return [key];
    };
    expect(await clearPartnerSignInLock(db, change(partner.id), counters)).toBe(true);
    expect(seen).toEqual([partner.slug]);
    expect(await consumeRateLimit(db, key, rule, NOW)).not.toBeNull();
    const last = (await auditOf(partner.id)).at(-1);
    expect(last).toMatchObject({
      action: "partner.sign_in_unlocked",
      actor: `staff:${staffId}`,
      data: { cleared: 1 },
    });
    await db.rateLimitCounter.deleteMany({ where: { scope: key.scope } });
  });
});
