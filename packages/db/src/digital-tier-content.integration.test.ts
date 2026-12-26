import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./index";
import type { ChangeDigitalOfferInput } from "./index";
import {
  buyDigital,
  changeTierOffer,
  createDbClients,
  createTier,
  createTierWorld,
  currentTierVersion,
  disconnectAll,
  publishTier,
  resetCommerceTables,
  TEST_DIGITAL_ACCESS_DAYS,
  testDatabaseUrl,
  TIER_BASE_PRICE as PRICE,
  TIER_CONTENT as CONTENT,
  tierLater as later,
  unwrap,
  type TierWorld,
} from "./test-support";

/**
 * مدد يلا ستارت (القرار 174): محتوى واحد يُشارَك بين المدد، وما يحدث اليوم حين يشتري مشترك ساري مدة أخرى.
 */
const WEEK_PRICE = 19_900;
const MS_PER_DAY = 86_400_000;

let db: Db;
let world: TierWorld;
let base: TierWorld["base"];

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  world = await createTierWorld(db);
  ({ base } = world);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const create = (slug: string, accessDays = 7, productId: string = randomUUID()) =>
  createTier(world, slug, accessDays, productId);
const currentVersionId = (productId: string, now: Date) =>
  currentTierVersion(world, productId, now);
const publish = (productId: string, now: Date) => publishTier(world, productId, now);
const change = (versionId: string, overrides: Partial<ChangeDigitalOfferInput> = {}, client = db) =>
  changeTierOffer(world, versionId, overrides, client);
const buy = (slug: string, versionId: string, priceMinor: number, now: Date) =>
  buyDigital(world, { slug, versionId, priceMinor }, now);
const content = async (versionId: string) =>
  (await db.digitalOffer.findUniqueOrThrow({ where: { versionId } })).content;

describe("محتوى واحد للمدد", () => {
  const EDITED = { sessions: [], meals: ["a", "b"] };

  it("الحفظ يصل إلى المدد المطابقة وحدها؛ المخصَّصة والنسخ السابقة لا تُمس", async () => {
    const week = unwrap(await create("yalla-week")).productId;
    const custom = unwrap(await create("yalla-custom", 30)).productId;
    const [weekVersion, customVersion] = await Promise.all(
      [week, custom].map((id) => currentVersionId(id, later(2))),
    );
    // مدة خُصّص محتواها: حفظ بلا مشاركة يكتبها وحدها
    const own = { sessions: [], meals: ["خاص"] };
    const alone = unwrap(await change(customVersion ?? "", { accessDays: 30, content: own }));
    expect(alone.sharedWith).toBe(0);
    expect(await content(weekVersion ?? "")).toEqual(CONTENT);

    // نسخة سابقة للأسبوع (غيّرنا سعره) تبقى على محتواها
    const repriced = unwrap(
      await change(weekVersion ?? "", { accessDays: 7, priceMinor: 9_900, now: later(6) }),
    );
    const saved = unwrap(
      await change(base.program.versionId, {
        content: EDITED,
        shareContent: true,
        now: later(7),
      }),
    );
    expect(saved).toMatchObject({ written: "content", sharedWith: 1 });
    expect(await content(base.program.versionId)).toEqual(EDITED);
    expect(await content(repriced.versionId)).toEqual(EDITED);
    expect(await content(weekVersion ?? "")).toEqual(CONTENT);
    expect(await content(customVersion ?? "")).toEqual(own);
    const shared = await db.auditLog.findFirstOrThrow({
      where: { action: "online.offer.updated", entityId: repriced.versionId },
      orderBy: { createdAt: "desc" },
    });
    expect(shared.data).toMatchObject({ sharedFromVersionId: base.program.versionId });
  });

  it("تغيير المدة مع المشاركة: النسخة الجديدة والمدد المطابقة بالمحتوى الجديد", async () => {
    const week = unwrap(await create("yalla-week")).productId;
    const weekVersion = await currentVersionId(week, later(2));
    const saved = unwrap(
      await change(base.program.versionId, {
        accessDays: 90,
        content: EDITED,
        shareContent: true,
      }),
    );
    expect(saved).toMatchObject({ written: "version", sharedWith: 1 });
    expect(await content(saved.versionId)).toEqual(EDITED);
    expect(await content(weekVersion)).toEqual(EDITED);
    // من اشترى بالنسخة السابقة على محتواها
    expect(await content(base.program.versionId)).toEqual(CONTENT);
  });

  it("حفظان متزامنان من مدتين: يتسلسلان بلا تعانق، والمحتوى واحد في النهاية", async () => {
    const week = unwrap(await create("yalla-week")).productId;
    const weekVersion = await currentVersionId(week, later(2));
    const clients = createDbClients(2);
    const A = { sessions: [], meals: ["A"] };
    const B = { sessions: [], meals: ["B"] };
    try {
      const results = await Promise.all([
        change(base.program.versionId, { content: A, shareContent: true }, clients[0]),
        change(weekVersion, { accessDays: 7, content: B, shareContent: true }, clients[1]),
      ]);
      expect(results.map((result) => result.ok)).toEqual([true, true]);
    } finally {
      await disconnectAll(clients);
    }
    const [one, two] = [await content(base.program.versionId), await content(weekVersion)];
    expect(one).toEqual(two);
    expect([A, B]).toContainEqual(one);
  });
});

describe("مشترك ساري يشتري مدة أخرى: السلوك اليوم", () => {
  it("اشتراكان مستقلان كل منهما من يوم دفعه؛ الأول لا يُمس، والأيام الباقية لا تُضاف إلى الثاني", async () => {
    const { productId } = unwrap(await create("yalla-week"));
    unwrap(await publish(productId, later(2)));
    const weekVersion = await currentVersionId(productId, later(3));
    const first = await buy("yalla-week", weekVersion, WEEK_PRICE, later(3));
    const secondAt = new Date(later(3).getTime() + 2 * MS_PER_DAY);
    const second = await buy(base.program.slug, base.program.versionId, PRICE, secondAt);

    const again = await db.digitalEnrollment.findUniqueOrThrow({
      where: { orderId: first.orderId },
    });
    expect([again.grantedAt, again.expiresAt]).toEqual([first.grantedAt, first.expiresAt]);
    expect(second.email).toBe(first.email);
    // الثاني يبدأ يوم دفعه بمدته وحدها: الأيام الخمسة الباقية من الأسبوع تجري معه لا بعده
    expect(second.expiresAt?.getTime()).toBe(
      secondAt.getTime() + TEST_DIGITAL_ACCESS_DAYS * MS_PER_DAY,
    );
    const remainingMs = (first.expiresAt?.getTime() ?? 0) - secondAt.getTime();
    expect(remainingMs / MS_PER_DAY).toBe(5);
    // والقاعدة تمنع غير ذلك: النهاية = الدفع + أيام العرض بالضبط
    await expect(
      db.$executeRaw`UPDATE digital_enrollments SET expires_at = expires_at + interval '5 days'
        WHERE order_id = ${second.orderId}::uuid`,
    ).rejects.toThrow();
  });
});
