import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  listServicePackages,
  PT_DESCRIPTIONS,
  PT_PACKAGES_2027,
  runPtDescribe,
  runPtImport,
  type Db,
  type PtImportData,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { failure, testDatabaseUrl, unwrap } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/** أوصاف باقات التدريب الشخصي: تُكتب للفارغ وحده، ولا تعرض شيئًا للبيع. */
const NOW = new Date("2027-01-12T07:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

let db: Db;
let clubId: string;
let clubSlug: string;
let staffEmail: string;
let data: PtImportData;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  clubSlug = (await db.club.findUniqueOrThrow({ where: { id: clubId } })).slug;
  const { id } = await createTestStaff(db, clubId, { role: "owner" });
  staffEmail = (await db.staffUser.findUniqueOrThrow({ where: { id } })).email;
  // المعرّف النصي فريد في القاعدة كلها، والقاعدة مشتركة بين الحزم
  const suffix = randomUUID().slice(0, 8);
  data = {
    ...PT_PACKAGES_2027,
    packages: PT_PACKAGES_2027.packages.map((line) => ({
      ...line,
      slug: `${line.slug}-${suffix}`,
    })),
  };
  const base = { apply: true, servicesEnabled: true, clubSlug, staffEmail, data, now: NOW };
  unwrap(await runPtImport(db, base));
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const describePackages = (apply = true, email = staffEmail) =>
  runPtDescribe(db, { apply, clubSlug, staffEmail: email, now: later(5) });
const packages = () => listServicePackages(db, clubId, later(10));
const actionsOf = async (apply = true) =>
  unwrap(await describePackages(apply)).lines.map((line) => line.action);

describe("أوصاف باقات التدريب الشخصي", () => {
  it("بلا apply خطة ولا كتابة", async () => {
    expect(await actionsOf(false)).toEqual(["write", "write", "write", "write"]);
    expect((await packages()).every((row) => row.summary.ar === "")).toBe(true);
  });

  it("يكتب الأربعة وتبقى مخفية بأسعارها، والإعادة بلا أثر", async () => {
    const prices = (await packages()).map((row) => row.current?.price.amountMinor);
    expect(await actionsOf()).toEqual(["write", "write", "write", "write"]);
    const rows = await packages();
    expect(rows.map((row) => row.summary)).toEqual(Object.values(PT_DESCRIPTIONS));
    expect(rows.map((row) => row.status)).toEqual(["draft", "draft", "draft", "draft"]);
    expect(rows.map((row) => row.current?.price.amountMinor)).toEqual(prices);
    expect(await actionsOf()).toEqual(["kept", "kept", "kept", "kept"]);
  });

  it("وصف كتبه المالك والباقة المؤرشفة لا يُمسان", async () => {
    const [first, second] = await packages();
    if (first === undefined || second === undefined) throw new Error("لا باقة");
    await db.product.update({ where: { id: first.id }, data: { summaryAr: "وصف المالك" } });
    await db.product.update({ where: { id: second.id }, data: { status: "archived" } });
    expect(await actionsOf()).toEqual(["kept", "kept", "write", "write"]);
    expect((await packages())[0]?.summary).toEqual({ ar: "وصف المالك", en: "" });
  });

  it("موظف مجهول: رفض بلا كتابة", async () => {
    expect(failure(await describePackages(true, "nobody@example.test")).reason).toBe(
      "price_import.staff_ambiguous",
    );
    expect((await packages()).every((row) => row.summary.ar === "")).toBe(true);
  });
});
