import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  listServicePackages,
  PT_IMPORT_ACTION,
  PT_PACKAGES_2027,
  runPtImport,
  updateServicePackage,
  type Db,
  type PtImportData,
  type PtImportRun,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  failure,
  testDatabaseUrl,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createServiceProduct, TEST_STAFF_ACTOR } from "./test-support/service-fixtures";
import { createTestStaff } from "./test-support/staff-fixtures";

/** القرار 187: باقات التدريب الشخصي مسودات، مرة واحدة، ولا تمس ما عدّله المالك. */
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
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function run(overrides: Partial<PtImportRun> = {}, client = db) {
  const base = { apply: true, servicesEnabled: true, clubSlug, staffEmail, data, now: NOW };
  return runPtImport(client, { ...base, ...overrides });
}

const packages = (now = later(5)) => listServicePackages(db, clubId, now);
const actions = (report: { lines: readonly { action: string }[] }) =>
  report.lines.map((line) => line.action);
const ALL_CREATE = ["create", "create", "create", "create"];
const ALL_DONE = ["done", "done", "done", "done"];

describe("استيراد باقات التدريب الشخصي", () => {
  it("بلا apply خطة بالأرقام ولا كتابة، ولو كانت الخدمات مغلقة", async () => {
    const report = unwrap(await run({ apply: false, servicesEnabled: false }));
    expect(actions(report)).toEqual(ALL_CREATE);
    expect(report.text[0]).toContain("675.00");
    expect(report.text[0]).toContain("المدفوعة 6، المجانية 2، الإجمالي 8");
    expect(await packages()).toEqual([]);
  });

  it("مع apply: أربع مسودات بأرقام المالك، وسطر ختم لكل واحدة", async () => {
    expect(actions(unwrap(await run()))).toEqual(ALL_CREATE);
    const rows = await packages();
    expect(
      rows.map(({ name, status, current }) => [
        name.ar,
        status,
        current?.price.amountMinor,
        current?.terms.package,
        current?.terms.validityDays,
        current?.terms.sessionMinutes,
      ]),
    ).toEqual([
      ["باقة البداية", "draft", 67_500, { kind: "sessions", sessions: 8, freeSessions: 2 }, 45, 60],
      [
        "باقة التطور",
        "draft",
        127_500,
        { kind: "sessions", sessions: 15, freeSessions: 3 },
        60,
        60,
      ],
      [
        "باقة الإنجاز",
        "draft",
        239_900,
        { kind: "sessions", sessions: 28, freeSessions: 4 },
        120,
        60,
      ],
      [
        "باقة التميز",
        "draft",
        327_500,
        { kind: "sessions", sessions: 35, freeSessions: 5 },
        150,
        60,
      ],
    ]);
    expect(await db.auditLog.count({ where: { clubId, action: PT_IMPORT_ACTION } })).toBe(4);
  });

  it("الإعادة بلا أثر: ما عدّله المالك وما أرشفه يبقى", async () => {
    unwrap(await run());
    const [first, second] = await packages();
    if (!first?.current || second === undefined) throw new Error("لا باقة");
    unwrap(
      await updateServicePackage(db, {
        productId: first.id,
        clubId,
        lockToken: first.lockToken,
        draft: {
          identity: { name: first.name, summary: first.summary, tier: null, sortOrder: 0 },
          priceMinor: 70_000,
          terms: first.current.terms,
        },
        canChangePublished: true,
        actor: TEST_STAFF_ACTOR,
        now: later(5),
      }),
    );
    await db.product.update({ where: { id: second.id }, data: { status: "archived" } });
    const before = await packages(later(10));
    expect(actions(unwrap(await run({ now: later(10) })))).toEqual(ALL_DONE);
    expect(await packages(later(10))).toEqual(before);
    expect(before[0]?.current?.price.amountMinor).toBe(70_000);
  });

  it("باقة أنشأها المالك بالعدد نفسه توقف سطرها وحده", async () => {
    await createServiceProduct(db, clubId, 60_000, {
      category: "personal_training",
      package: { kind: "sessions", sessions: 8, freeSessions: 2 },
      validityDays: 20,
      sessionMinutes: 50,
      private: false,
    });
    const report = unwrap(await run());
    expect(actions(report)).toEqual(["blocked", "create", "create", "create"]);
    expect(await packages()).toHaveLength(4);
  });

  it("الخدمات مغلقة أو نادٍ مجهول أو موظف مجهول: رفض بلا كتابة", async () => {
    for (const [overrides, reason] of [
      [{ servicesEnabled: false }, "pt_import.services_closed"],
      [{ clubSlug: "no-such-club" }, "price_import.club_ambiguous"],
      [{ staffEmail: "nobody@example.test" }, "price_import.staff_ambiguous"],
    ] as const) {
      expect(failure(await run(overrides)).reason).toBe(reason);
    }
    expect(await packages()).toEqual([]);
  });

  it("خطأ في سطر أخير يتراجع عن الكل", async () => {
    const [first, ...rest] = data.packages;
    if (first === undefined) throw new Error("لا سطر");
    const broken = { ...data, packages: [...rest, { ...first, priceMinor: 0 }] };
    expect(failure(await run({ data: broken })).reason).toBe("pt_import.invalid_line");
    expect(await packages()).toEqual([]);
  });

  it("تشغيلان معًا: أربع باقات لا ثمان", async () => {
    const clients = createDbClients(2);
    const reports = await Promise.all(clients.map((client) => run({}, client)));
    await disconnectAll(clients);
    expect(reports.map((report) => actions(unwrap(report))).sort()).toEqual([ALL_CREATE, ALL_DONE]);
    expect(await packages()).toHaveLength(4);
  });
});
