import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createApprovedDigitalProgram,
  createTestClub,
  createTestStaff,
  orderInput,
  resetCommerceTables,
  TEST_NOW,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { STAFF_ROLES, type StaffRole } from "@masar/domain";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import { getAdminDictionary } from "@/i18n/admin";
import type { StaffContext } from "../session";

/**
 * من يقرأ البيانات الصحية وماذا يُسجَّل (EA-042، القرار 159). الصفحتان نفساهما بالحارس الحقيقي وقاعدة
 * حقيقية؛ المستبدل قراءة الكوكي وحدها.
 */
const PRICE = 49_900;
const QUESTION = "عندي انزلاق غضروفي في الظهر، هل أكمل التمرين؟";
const ANSWER = "توقف عن الرفع وراجع طبيبك";
const PRIORITY = "ميل الكتف الأيمن";
const NOT_FOUND = "NEXT_NOT_FOUND";
const READERS: readonly StaffRole[] = ["owner", "manager"];
const HEALTH_LINKS = ["/admin/online/cases", "/admin/online/scans"];

let db: Db;
let clubId = "";
let orderId = "";
const state: { current: StaffContext | null } = { current: null };

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL: "http://127.0.0.1:3100" }) }));
vi.mock("@/server/admin/flag", () => ({ isAdminEnabled: () => true }));
vi.mock("@/server/admin/session", () => ({
  currentStaffSession: () => Promise.resolve(state.current),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
}));

const { protect, sealText, supportCasePurpose } = await import("@/server/online/vault");
const { listAdminMemberScans, listAdminSupportCases } = await import("./health");
const { default: CasesPage } = await import("@/app/admin/(panel)/online/cases/page");
const { default: ScansPage } = await import("@/app/admin/(panel)/online/scans/page");
const { default: OverviewPage } = await import("@/app/admin/(panel)/online/page");
const { EmpirePulseSection } = await import("@/components/admin/overview/empire-pulse");

const PAGES = [
  {
    path: "cases",
    open: () => CasesPage({ searchParams: Promise.resolve({}) }),
    read: listAdminSupportCases,
    texts: [QUESTION, ANSWER],
    audit: { entityType: "digital_support_case", action: "health_cases_viewed" },
  },
  {
    path: "scans",
    open: () => ScansPage({ searchParams: Promise.resolve({}) }),
    read: listAdminMemberScans,
    texts: [PRIORITY],
    audit: { entityType: "digital_enrollment", action: "health_scans_viewed" },
  },
] as const;

async function seedSubscriber(): Promise<void> {
  const offer = await createApprovedDigitalProgram(db, clubId, PRICE, demoProgram);
  const input = orderInput(offer.program.slug, PRICE, {
    buyer: testBuyer(testPhone(1)),
    digital: { ...offer.checkout, email: "subscriber@example.test" },
  });
  ({ orderId } = unwrap(await createOrder(db, input)));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now: TEST_NOW, actor: "provider" }));
  const purpose = supportCasePurpose(orderId);
  // سؤالان للمشترك نفسه: معرّفه يُكتب في السطر مرة واحدة
  for (const status of ["answered", "closed"]) {
    await db.digitalSupportCase.create({
      data: {
        orderId,
        status,
        question: sealText(QUESTION, purpose),
        answer: sealText(ANSWER, purpose),
        resolvedAt: TEST_NOW,
      },
    });
  }
  const scan = {
    overallScore: 71,
    postureGradeAr: "متوسط",
    shoulderToHipRatio: 1.3,
    topPriorityAr: PRIORITY,
    capturedAtIso: TEST_NOW.toISOString(),
  };
  await db.digitalEnrollment.update({
    where: { orderId },
    data: {
      profile: protect({ gender: "female", bodyScanBaseline: scan }, `profile:${orderId}`),
      profileRevision: { increment: 1 },
    },
  });
}

async function actAs(role: StaffRole): Promise<StaffContext> {
  const { id } = await createTestStaff(db, clubId, { role });
  const staff = { id, clubId, role } as StaffContext["staff"];
  const context = { staff, stage: "full" } as StaffContext;
  state.current = context;
  return context;
}

const html = (element: ReactElement) => renderToStaticMarkup(element);

function auditRows() {
  return db.auditLog.findMany({
    where: { action: { startsWith: "health_" } },
    select: {
      clubId: true,
      entityType: true,
      entityId: true,
      action: true,
      actor: true,
      data: true,
    },
  });
}

beforeAll(async () => {
  vi.stubEnv("ONLINE_DATA_KEYS", "");
  vi.stubEnv("ONLINE_DATA_KEY", "ab".repeat(32));
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  await seedSubscriber();
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE audit_logs`;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe.each(PAGES)("صفحة $path", ({ open, read, texts, audit }) => {
  it.each(READERS)("%s يقرأ، ولكل فتح سطر تدقيق واحد بالمعرّفات وحدها", async (role) => {
    const { staff } = await actAs(role);
    const markup = html(await open());
    for (const text of texts) {
      expect(markup).toContain(text);
    }
    const row = {
      ...audit,
      clubId,
      entityId: clubId,
      actor: `staff:${staff.id}`,
      data: { count: 1, orderIds: orderId },
    };
    expect(await auditRows()).toEqual([row]);
    await open();
    expect(await auditRows()).toEqual([row, row]);
    const written = JSON.stringify(await db.auditLog.findMany());
    for (const secret of [QUESTION, ANSWER, PRIORITY, "subscriber", "female"]) {
      expect(written).not.toContain(secret);
    }
  });

  it.each(STAFF_ROLES.filter((role) => !READERS.includes(role)))(
    "%s: 404 كأي صفحة ممنوعة، ومن طبقة البيانات نفسها رفض، بلا سطر قراءة",
    async (role) => {
      const context = await actAs(role);
      await expect(open()).rejects.toThrow(NOT_FOUND);
      await expect(read(context)).rejects.toMatchObject({ code: "forbidden" });
      expect(await auditRows()).toEqual([]);
    },
  );

  it("تعذّر كتابة التدقيق: لا يُعرض شيء", async () => {
    await actAs("owner");
    await db.$executeRaw`ALTER TABLE audit_logs ADD CONSTRAINT refuse_all CHECK (false) NOT VALID`;
    try {
      await expect(open()).rejects.toThrow(/refuse_all/);
    } finally {
      await db.$executeRaw`ALTER TABLE audit_logs DROP CONSTRAINT refuse_all`;
    }
  });
});

describe("مداخل الصفحتين", () => {
  async function markup(role: StaffRole): Promise<string> {
    await actAs(role);
    const text = getAdminDictionary().overview.pulse;
    const pulse = await EmpirePulseSection({ clubId, role, text });
    return html(await OverviewPage()) + html(pulse);
  }

  it("المبيعات لا ترى بطاقة التذاكر ولا المسوحات ولا تنبيهها، والمدير يراها", async () => {
    const open = await db.digitalSupportCase.create({
      data: { orderId, question: sealText(QUESTION, supportCasePurpose(orderId)) },
    });
    const sales = await markup("sales");
    const manager = await markup("manager");
    await db.digitalSupportCase.delete({ where: { id: open.id } });
    for (const link of HEALTH_LINKS) {
      expect(sales).not.toContain(link);
      expect(manager).toContain(link);
    }
    // رابط الاستفسارات ثلاث مرات للمدير: رقم «استفسارات مفتوحة» وقسمها في لوحة يلا ستارت، وشريحة المتابعة
    expect(manager.split(HEALTH_LINKS[0] ?? "")).toHaveLength(4);
    expect(sales).toContain("/admin/online/enrollments");
    expect(await auditRows()).toEqual([]);
  });
});
