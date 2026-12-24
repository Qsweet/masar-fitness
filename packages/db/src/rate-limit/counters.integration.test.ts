import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../client";
import { analyzeTable, assertTestDatabase, createDbClients, disconnectAll } from "../test-support";
import {
  clearRateLimits,
  consumeRateLimit,
  findExhaustedRateLimits,
  purgeExpiredRateLimits,
  releaseRateLimit,
  type RateLimitKey,
} from "./counters";

const NOW = new Date("2026-12-26T09:00:00Z");
const RULE = { limit: 7, windowMs: 600_000 };
const AFTER_WINDOW = new Date(NOW.getTime() + RULE.windowMs);
const SCOPE = "test.counters";
const CLIENTS = 4;
const PARALLEL = 60;
const PURGE_BATCH = 20;

let clients: Db[];
let db: Db;

beforeAll(() => {
  clients = createDbClients(CLIENTS);
  const [first] = clients;
  if (first === undefined) throw new Error("no client");
  db = first;
});

beforeEach(async () => {
  await db.rateLimitCounter.deleteMany({ where: { scope: { startsWith: SCOPE } } });
});

afterAll(async () => {
  await db.rateLimitCounter.deleteMany({ where: { scope: { startsWith: SCOPE } } });
  await disconnectAll(clients);
});

function key(subject: string): RateLimitKey {
  return { scope: SCOPE, subjectHash: createHash("sha256").update(subject).digest("hex") };
}

async function hitsOf(target: RateLimitKey): Promise<number | null> {
  const row = await db.rateLimitCounter.findUnique({ where: { scope_subjectHash: target } });
  return row?.hits ?? null;
}

/** محاولات متوازية فعلًا على عدة مجمَّعات اتصال، كعمليات خادم منفصلة. */
function burst(target: RateLimitKey, now: Date) {
  return Promise.all(
    Array.from({ length: PARALLEL }, (_, index) =>
      consumeRateLimit(clients[index % CLIENTS] ?? db, target, RULE, now),
    ),
  );
}

async function createWindows(count: number, windowEndsAt: Date): Promise<void> {
  await db.rateLimitCounter.createMany({
    data: Array.from({ length: count }, (_, index) => ({
      ...key(`old-${String(count)}-${String(index)}`),
      hits: 1,
      windowEndsAt,
    })),
  });
}

describe("عدّاد حد المحاولات المشترك", () => {
  it("60 محاولة متوازية من أربعة اتصالات: يمر الحد بالضبط، وبأرقام متتابعة", async () => {
    const results = (await burst(key("burst"), NOW)).filter((hit) => hit !== null);
    expect(results.map((hit) => hit.hits).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(await hitsOf(key("burst"))).toBe(RULE.limit);
  });

  it("تجدد النافذة تحت التزامن: الحد بالضبط مرة أخرى، لا ضعفه", async () => {
    await burst(key("rollover"), NOW);
    const later = await burst(key("rollover"), AFTER_WINDOW);
    expect(later.filter((hit) => hit !== null)).toHaveLength(RULE.limit);
  });

  it("المرفوضة لا تُعدّ ولا تمدّد النافذة، وتُفتح عند انتهائها", async () => {
    await burst(key("fixed"), NOW);
    const late = new Date(AFTER_WINDOW.getTime() - 1);
    expect(await consumeRateLimit(db, key("fixed"), RULE, late)).toBeNull();
    expect(await consumeRateLimit(db, key("fixed"), RULE, AFTER_WINDOW)).toMatchObject({ hits: 1 });
  });

  it("المفاتيح مستقلة بالنطاق وبالصاحب", async () => {
    await burst(key("a"), NOW);
    const otherScope = { ...key("a"), scope: `${SCOPE}.other` };
    expect(await consumeRateLimit(db, key("b"), RULE, NOW)).toMatchObject({ hits: 1 });
    expect(await consumeRateLimit(db, otherScope, RULE, NOW)).toMatchObject({ hits: 1 });
  });

  it("الرد ينقص نافذة الحجز وحدها، ولا ينزل عن الصفر", async () => {
    const first = await consumeRateLimit(db, key("release"), RULE, NOW);
    const endsAt = first?.windowEndsAt ?? NOW;
    await releaseRateLimit(db, key("release"), endsAt);
    await releaseRateLimit(db, key("release"), endsAt);
    expect(await hitsOf(key("release"))).toBe(0);
    await consumeRateLimit(db, key("release"), RULE, AFTER_WINDOW);
    await releaseRateLimit(db, key("release"), endsAt);
    expect(await hitsOf(key("release"))).toBe(1);
  });

  it("قراءة المقفل بلا عدّ، ثم المسح يفتحه", async () => {
    const target = key("locked");
    const hashes = [target.subjectHash, key("free").subjectHash];
    await burst(target, NOW);
    const locked = await findExhaustedRateLimits(db, SCOPE, hashes, RULE.limit, NOW);
    expect([...locked]).toEqual([target.subjectHash]);
    expect((await findExhaustedRateLimits(db, SCOPE, hashes, RULE.limit, AFTER_WINDOW)).size).toBe(
      0,
    );
    expect(await clearRateLimits(db, [target])).toBe(1);
    expect(await clearRateLimits(db, [])).toBe(0);
    expect(await consumeRateLimit(db, target, RULE, NOW)).toMatchObject({ hits: 1 });
  });

  it("التنظيف محدود بدفعة، ولا يمس نافذة حيّة", async () => {
    // أقدم من أي صف آخر في القاعدة، فتأخذها الدفعة أولًا
    const old = new Date("2001-01-01T00:00:00Z");
    await createWindows(PURGE_BATCH + 5, old);
    await consumeRateLimit(db, key("live"), RULE, NOW);
    expect(await purgeExpiredRateLimits(db, NOW)).toBe(PURGE_BATCH);
    const remaining = await db.rateLimitCounter.count({ where: { windowEndsAt: old } });
    expect(remaining).toBe(5);
    expect(await hitsOf(key("live"))).toBe(1);
  });

  it("إحصاءات الجدول قديمة (ENG-093): حد الدفعة نفسه، على اتصال واحد وعلى أربعة معًا", async () => {
    // ANALYZE بعد حذف كل الصفوف: صفحة بلا صفوف، كما يتركها التنظيف نفسه. وهي نفسها على قاعدة جديدة أو مستعملة
    const old = new Date("2001-01-01T00:00:00Z");
    await assertTestDatabase(db);
    await db.$executeRaw`TRUNCATE rate_limit_counters`;
    await createWindows(1, old);
    await db.rateLimitCounter.deleteMany({});
    await analyzeTable(db, "rate_limit_counters");
    await createWindows(PURGE_BATCH * (CLIENTS + 2), old);
    expect(await purgeExpiredRateLimits(db, NOW)).toBe(PURGE_BATCH);
    const together = await Promise.all(
      clients.map((client) => purgeExpiredRateLimits(client, NOW)),
    );
    expect(together).toEqual(clients.map(() => PURGE_BATCH));
    expect(await db.rateLimitCounter.count({ where: { windowEndsAt: old } })).toBe(PURGE_BATCH);
  });
});
