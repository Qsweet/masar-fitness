import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  COACH_IMPORT_ACTION,
  createDb,
  parseCoachArgs,
  runCoachImport,
  saveServiceCoach,
  type CoachImportArgs,
  type CoachImportReport,
  type CoachImportRun,
  type Db,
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
import { TEST_STAFF_ACTOR } from "./test-support/service-fixtures";
import { createTestStaff } from "./test-support/staff-fixtures";

/** القرار 189: أمر إدخال المدربين. الأسماء مصطنعة. */
const NOW = new Date("2027-01-12T07:00:00Z");
const LINES = [
  "مدرب ألف|Coach Alpha|08:00-17:00",
  "مدرب باء|Coach Beta|16:00-01:00",
  "مدرب جيم|Coach Gamma|13:00-22:00",
  "مدرب دال|Coach Delta|15:00-00:00",
];

let db: Db;
let clubId: string;
let clubSlug: string;
let staffEmail: string;

function parsed(coaches = LINES, category = "personal-training", daysOff = "fri"): CoachImportArgs {
  const args = parseCoachArgs({ coaches, category, daysOff, minutes: "60", seats: "1" });
  if (!args.ok) {
    throw new Error(args.errors.join("\n"));
  }
  return args.value;
}

const errorsOf = (coaches: readonly string[], category?: string, daysOff?: string) => {
  const args = parseCoachArgs({ coaches, category, daysOff });
  return args.ok ? [] : args.errors;
};

function run(over: Partial<CoachImportRun> = {}, client = db) {
  const base = { apply: true, servicesEnabled: true, clubSlug, staffEmail, now: NOW };
  return runCoachImport(client, { ...base, args: parsed(), ...over });
}

const actions = (report: CoachImportReport) => report.coaches.map((coach) => coach.action);
const all = (action: string) => LINES.map(() => action);

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  clubSlug = (await db.club.findUniqueOrThrow({ where: { id: clubId } })).slug;
  const { id } = await createTestStaff(db, clubId, { role: "owner" });
  staffEmail = (await db.staffUser.findUniqueOrThrow({ where: { id } })).email;
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("قراءة سطر الأمر", () => {
  it("وردية تعبر منتصف الليل، وأيام الإجازة، والأرقام العربية", () => {
    const [coach] = parsed(["مدرب ألف | Coach Alpha | ١٦:٠٠-٠١:٠٠"], "rehab", "fri,sat").coaches;
    expect(coach?.windows.map((window) => window.weekday)).toEqual([0, 1, 2, 3, 4]);
    expect(coach?.windows[0]).toMatchObject({ startMinute: 960, endMinute: 1500 });
    expect(parsed(LINES, "swimming", "none").coaches[0]?.windows).toHaveLength(7);
  });

  it("كل خطأ برسالته", () => {
    expect(errorsOf([])).toHaveLength(3);
    // السباحة جماعية: مدتها وعددها لا يُفترضان
    expect(errorsOf(LINES, "swimming", "fri")).toHaveLength(2);
    expect(errorsOf(["مدرب|Coach|8-17"], "rehab", "fri")[0]).toContain("الدوام غير مفهوم");
    expect(errorsOf(["مدرب|Coach"], "rehab", "fri")[0]).toContain("ثلاثة أجزاء");
    expect(errorsOf(["مدرب|Coach|08:00-08:30"], "rehab", "fri")[0]).toContain("أقصر من حصة");
    expect(errorsOf(["مدرب|C|08:00-17:00"], "rehab", "fri")[0]).toContain("الاسم باللغتين");
    expect(errorsOf(LINES, "yoga", "fri")[0]).toContain("--category");
    expect(errorsOf(LINES, "rehab", "friday")[0]).toContain("يوم إجازة غير معروف");
    expect(errorsOf([...LINES, ...LINES], "rehab", "fri")).toHaveLength(8);
  });
});

describe("الأمر على القاعدة", () => {
  it("الخطة بلا كتابة ولو كانت الخدمات مغلقة، وفيها مواعيد كل مدرب في الأسبوع", async () => {
    const report = unwrap(await run({ apply: false, servicesEnabled: false }));
    expect(actions(report)).toEqual(all("create"));
    expect(report.coaches.map((coach) => coach.weekly)).toEqual([54, 54, 54, 54]);
    expect(await db.serviceCoach.count({ where: { clubId } })).toBe(0);
  });

  it("التطبيق ينشئ المدربين بساعاتهم ومواعيدهم، وإعادته بلا أثر", async () => {
    const report = unwrap(await run());
    expect(actions(report)).toEqual(all("create"));
    const coaches = await db.serviceCoach.findMany({ where: { clubId }, include: { hours: true } });
    expect(coaches).toHaveLength(4);
    for (const coach of coaches) {
      expect(coach).toMatchObject({ active: true, autoSlots: true, autoSlotMinutes: 60 });
      expect(coach.hours).toHaveLength(6);
    }
    const slots = await db.serviceSlot.count({ where: { clubId } });
    // 26 يومًا بتسعة مواعيد لكل مدرب، ناقص ما مضى من صباح اليوم
    expect(slots).toBe(4 * 26 * 9 - 3);
    expect(report.slots).toBe(slots);
    expect(await db.auditLog.count({ where: { clubId, action: COACH_IMPORT_ACTION } })).toBe(4);

    const again = unwrap(await run());
    expect(actions(again)).toEqual(all("done"));
    expect(again.slots).toBe(0);
    expect(await db.serviceSlot.count({ where: { clubId } })).toBe(slots);
  });

  it("ما عدّله المالك لا يعود، ومدرب أنشأه بيده بالاسم نفسه لا يُمس ولا يُكرَّر", async () => {
    const panel = { clubId, actor: TEST_STAFF_ACTOR, now: NOW, active: true } as const;
    const own = { ar: "مدرب باء", en: "Coach B" };
    unwrap(await saveServiceCoach(db, { ...panel, name: own, category: "rehab" }));
    expect(actions(unwrap(await run()))).toEqual(["create", "blocked", "create", "create"]);
    const first = await db.serviceCoach.findFirstOrThrow({ where: { clubId, nameAr: "مدرب ألف" } });
    const renamed = { ar: "اسم جديد", en: "New name" };
    unwrap(
      await saveServiceCoach(db, {
        ...panel,
        coachId: first.id,
        name: renamed,
        category: "personal_training",
      }),
    );
    expect(actions(unwrap(await run()))).toEqual(["done", "blocked", "done", "done"]);
    expect(await db.serviceCoach.count({ where: { clubId } })).toBe(4);
  });

  it("تشغيلان معًا ينشئان كل مدرب مرة", async () => {
    const clients = createDbClients(2);
    try {
      const reports = await Promise.all(clients.map((client) => run({}, client)));
      expect(reports.every((report) => report.ok)).toBe(true);
      expect(await db.serviceCoach.count({ where: { clubId } })).toBe(4);
    } finally {
      await disconnectAll(clients);
    }
  });

  it("يُرفض والخدمات مغلقة، أو البريد ليس لمالك نشط، ولا يُكتب شيء", async () => {
    expect(failure(await run({ servicesEnabled: false })).reason).toBe(
      "coach_import.services_closed",
    );
    const { id } = await createTestStaff(db, clubId, { role: "manager" });
    const other = (await db.staffUser.findUniqueOrThrow({ where: { id } })).email;
    expect((await run({ staffEmail: other })).ok).toBe(false);
    expect((await run({ staffEmail: "nobody@example.test" })).ok).toBe(false);
    expect((await run({ clubSlug: "no-such-club" })).ok).toBe(false);
    expect(await db.serviceCoach.count({ where: { clubId } })).toBe(0);
  });
});
