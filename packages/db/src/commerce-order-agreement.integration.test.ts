import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./client";
import { createOrder } from "./commerce";
import { getOrderDetail } from "./orders-admin";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type TestProduct,
} from "./test-support";

/** موافقة شراء النادي على الطلب (القرار 161): تُكتب مع رأس الطلب في معاملته، أو تبقى NULL. */
const PRICE = 100_000;
const AGREEMENT = { termsVersion: "a".repeat(64), returnsVersion: "b".repeat(64) };
const SEALED = { termsVersion: "1".repeat(64), returnsVersion: "2".repeat(64) };
const OTHER = { termsVersion: "c".repeat(64), returnsVersion: "d".repeat(64) };
const NOW = new Date("2026-12-25T09:30:00.000Z");
const COLUMNS = ["terms_accepted_at", "terms_version", "returns_version"] as const;
const MIGRATION = readFileSync(
  new URL(
    "../prisma/migrations/20261231100000_order_purchase_agreement/migration.sql",
    import.meta.url,
  ),
  "utf8",
);
const ADD_COLUMNS = /^ALTER TABLE "orders"[^;]*;/m.exec(MIGRATION)?.[0] ?? "";

class RolledBack extends Error {}

let db: Db;
let clubId: string;
let plan: TestProduct;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const input = (index: number) =>
  orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(index)), now: NOW });

const stored = (id: string) =>
  db.order.findUniqueOrThrow({
    where: { id },
    select: { termsAcceptedAt: true, termsVersion: true, returnsVersion: true, createdAt: true },
  });

describe("موافقة الشراء على الطلب", () => {
  it("تُحفظ النسختان ووقت الخادم (وقت إنشاء الطلب)، وتظهر في تفصيل اللوحة", async () => {
    const created = unwrap(await createOrder(db, { ...input(1), agreement: AGREEMENT }));
    expect(await stored(created.orderId)).toEqual({
      termsAcceptedAt: NOW,
      termsVersion: AGREEMENT.termsVersion,
      returnsVersion: AGREEMENT.returnsVersion,
      createdAt: NOW,
    });
    const detail = await getOrderDetail(db, clubId, created.orderId, NOW);
    expect(detail?.agreement).toEqual({ acceptedAt: NOW, ...AGREEMENT });
  });

  it("بلا موافقة مطلوبة: الأعمدة الثلاثة NULL، ولا موافقة في تفصيل اللوحة", async () => {
    const created = unwrap(await createOrder(db, input(2)));
    expect(await stored(created.orderId)).toMatchObject({
      termsAcceptedAt: null,
      termsVersion: null,
      returnsVersion: null,
    });
    expect((await getOrderDetail(db, clubId, created.orderId, NOW))?.agreement).toBeNull();
  });

  it("إعادة بالمفتاح نفسه بعد تغيّر النص: الطلب الأول وموافقته كما خُتمت", async () => {
    const request = { ...input(3), agreement: AGREEMENT };
    const first = unwrap(await createOrder(db, request));
    const again = unwrap(await createOrder(db, { ...request, agreement: OTHER }));
    expect(again).toMatchObject({ orderId: first.orderId, replayed: true });
    expect(await stored(first.orderId)).toMatchObject(AGREEMENT);
  });

  it("طلب رُفض (تغيّر السعر) لا يترك موافقة ولا عميلًا", async () => {
    const request = { ...input(4), quotedTotalMinor: PRICE - 1, agreement: AGREEMENT };
    const refused = await createOrder(db, request);
    expect(refused.ok ? null : refused.error.reason).toBe("cart.price_changed");
    expect(await db.order.count({ where: { termsVersion: AGREEMENT.termsVersion } })).toBe(2);
    expect(await db.customer.count({ where: { phoneE164: testPhone(4) } })).toBe(0);
  });
});

describe("الموافقة جزء من لقطة الطلب", () => {
  it("القاعدة ترفض تعديلها ومسحها وتعبئتها لاحقًا (orders_guard_update)", async () => {
    const sealed = unwrap(await createOrder(db, { ...input(5), agreement: SEALED }));
    const bare = unwrap(await createOrder(db, input(6)));
    const forged = "e".repeat(64);
    await expect(
      db.$executeRaw`UPDATE orders SET terms_version = ${forged} WHERE id = ${sealed.orderId}::uuid`,
    ).rejects.toThrow();
    await expect(
      db.$executeRaw`UPDATE orders SET terms_accepted_at = NULL, terms_version = NULL,
        returns_version = NULL WHERE id = ${sealed.orderId}::uuid`,
    ).rejects.toThrow();
    await expect(
      db.$executeRaw`UPDATE orders SET terms_accepted_at = now(), terms_version = ${forged},
        returns_version = ${forged} WHERE id = ${bare.orderId}::uuid`,
    ).rejects.toThrow();
    expect(await stored(sealed.orderId)).toMatchObject({ termsAcceptedAt: NOW, ...SEALED });
    expect(await stored(bare.orderId)).toMatchObject({ termsAcceptedAt: null, termsVersion: null });
  });
});

describe("ترحيل أعمدة الموافقة", () => {
  it("جملة واحدة: إضافة أعمدة تقبل NULL بلا افتراضي ولا تعبئة ولا فهرس", () => {
    expect(ADD_COLUMNS).not.toBe("");
    const statements = MIGRATION.split("\n")
      .filter((line) => !line.startsWith("--") && line.trim() !== "")
      .join("\n");
    expect(statements).toBe(
      `BEGIN;\nSET LOCAL lock_timeout = '60s';\n\n${ADD_COLUMNS}\n\nCOMMIT;`.replaceAll(
        "\n\n",
        "\n",
      ),
    );
    expect(ADD_COLUMNS).not.toMatch(/NOT NULL|DEFAULT|UPDATE|INDEX|CONSTRAINT|CHECK/i);
  });

  it("تُطبَّق على جدول بصورته السابقة وفيه طلبات: الصفوف باقية والأعمدة NULL", async () => {
    const before = await db.order.count();
    expect(before).toBeGreaterThan(0);
    const run = db.$transaction(async (tx) => {
      // الصورة السابقة للجدول بصفوفها، داخل معاملة تُلغى: لا أثر على القاعدة المشتركة
      for (const column of COLUMNS) {
        await tx.$executeRawUnsafe(`ALTER TABLE "orders" DROP COLUMN "${column}"`);
      }
      await tx.$executeRawUnsafe(ADD_COLUMNS);
      const rows = await tx.$queryRaw<{ total: bigint; filled: bigint }[]>`
        SELECT count(*) AS total,
          count(*) FILTER (WHERE terms_accepted_at IS NOT NULL OR terms_version IS NOT NULL
            OR returns_version IS NOT NULL) AS filled
        FROM orders`;
      const columns = await tx.$queryRaw<
        { name: string; nullable: string; fallback: string | null }[]
      >`
        SELECT column_name AS name, is_nullable AS nullable, column_default AS fallback
        FROM information_schema.columns
        WHERE table_name = 'orders' AND column_name = ANY(${[...COLUMNS]})
        ORDER BY column_name`;
      expect(rows[0]).toEqual({ total: BigInt(before), filled: 0n });
      expect(columns).toEqual([
        { name: "returns_version", nullable: "YES", fallback: null },
        { name: "terms_accepted_at", nullable: "YES", fallback: null },
        { name: "terms_version", nullable: "YES", fallback: null },
      ]);
      throw new RolledBack();
    });
    await expect(run).rejects.toBeInstanceOf(RolledBack);
    // أُلغيت المعاملة: الموافقات المختومة قبلها كما هي
    expect(await db.order.count({ where: { termsVersion: AGREEMENT.termsVersion } })).toBe(2);
  });
});
