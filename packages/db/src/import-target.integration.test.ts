import { afterAll, beforeAll, expect, it } from "vitest";
import { resolveImportStaff } from "./catalog-admin/import-target";
import { createDb, type Db } from "./index";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "./test-support";

/** موظف أوامر الأسعار والباقات (`prices:import` و`pt:import` و`plans:launch`): مالك نشط وحده. */
const REFUSED = { ok: false, error: { reason: "price_import.staff_ambiguous" } };

let db: Db;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("المالك النشط ببريده أو وحيدًا؛ ومدير أو مالك موقوف أو مجهول أو مالكان بلا بريد: رفض", async () => {
  const clubId = await createTestClub(db);
  const owner = await createTestStaff(db, clubId, { role: "owner" });
  const manager = await createTestStaff(db, clubId, { role: "manager" });
  const disabled = await createTestStaff(db, clubId, { role: "owner", status: "disabled" });
  const resolve = (email?: string) => resolveImportStaff(db, clubId, email);
  expect(await resolve()).toEqual({ ok: true, value: owner.id });
  expect(await resolve(owner.email.toUpperCase())).toEqual({ ok: true, value: owner.id });
  for (const email of [manager.email, disabled.email, "nobody@example.test"]) {
    expect(await resolve(email)).toMatchObject(REFUSED);
  }
  await createTestStaff(db, clubId, { role: "owner" });
  expect(await resolve()).toMatchObject(REFUSED);
});
