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
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import { getAdminDictionary } from "@/i18n/admin";

/**
 * توجيه المدرب على قراءات المشترك، بقاعدة حقيقية وملف مختوم: الاسم الظاهر للمشترك هو المكتوب في النموذج
 * أو الافتراضي المنشور، لا اسم حساب الموظف؛ وما يرفضه مخطط القراءة لا يُكتب فلا تضيع القراءات.
 */
const PRICE = 49_900;
const NOTE = "ركّز هذا الأسبوع على فتح الورك";
const TYPED_NAME = "الكابتن سلمان";
const ACCOUNT_NAME = "حساب موظف لا يظهر للمشترك";
const MAX_NAME_CODE_POINTS = 80;
/**
 * محرف خارج المستوى الأساسي: وحدتا UTF-16 لمحرف واحد. مخطط الكتابة ومخطط القراءة يعدّان بالمحارف، فلو
 * عدّ أحدهما بالوحدات لقبل الأول ما يرفضه الثاني.
 */
const ASTRAL = "𝒜";
const ASTRAL_NAME = ASTRAL.repeat(MAX_NAME_CODE_POINTS);
const SCAN = {
  overallScore: 71,
  postureGradeAr: "متوسط",
  shoulderToHipRatio: 1.3,
  topPriorityAr: "ميل الكتف الأيمن",
  capturedAtIso: TEST_NOW.toISOString(),
};
const TEXT = getAdminDictionary();
const DEFAULT_NAME = TEXT.online.scans.coachNameDefault;

class Redirected extends Error {}

let db: Db;
let clubId = "";
let orderId = "";
let staff = { id: "", clubId: "", role: "owner", displayName: ACCOUNT_NAME };

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));
vi.mock("@/server/admin/guard", () => ({ requireStaff: () => Promise.resolve({ staff }) }));

const { protect } = await import("@/server/online/vault");
const { isStorableProfileMeta, readExtendedProfile } = await import("@/server/online/portal");
const { saveCoachScanReviewAction } = await import("./online-support");

function form(coachName: string | null): FormData {
  const data = new FormData();
  data.set("orderId", orderId);
  data.set("noteAr", NOTE);
  if (coachName !== null) {
    data.set("coachName", coachName);
  }
  return data;
}

async function storedMeta() {
  const row = await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
  return readExtendedProfile(orderId, row.profile);
}

beforeAll(async () => {
  vi.stubEnv("ONLINE_DATA_KEYS", "");
  vi.stubEnv("ONLINE_DATA_KEY", "ab".repeat(32));
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  const owner = await createTestStaff(db, clubId, { role: "owner", displayName: ACCOUNT_NAME });
  staff = { id: owner.id, clubId, role: "owner", displayName: ACCOUNT_NAME };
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
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE audit_logs`;
  await db.digitalEnrollment.update({
    where: { orderId },
    data: { profile: protect({ gender: "female", bodyScanBaseline: SCAN }, `profile:${orderId}`) },
  });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("saveCoachScanReviewAction: الاسم الظاهر للمشترك", () => {
  it.each([
    { label: "حقل فارغ", typed: "   ", shown: DEFAULT_NAME },
    { label: "بلا حقل", typed: null, shown: DEFAULT_NAME },
    { label: "اسم مكتوب", typed: `  ${TYPED_NAME} `, shown: TYPED_NAME },
  ])("$label: يُحفظ «$shown» لا اسم الحساب", async ({ typed, shown }) => {
    await expect(saveCoachScanReviewAction({ error: null }, form(typed))).rejects.toThrow(
      Redirected,
    );
    const meta = await storedMeta();
    expect(meta.coachScanReview).toMatchObject({ noteAr: NOTE, reviewedByName: shown });
    expect(meta.bodyScanBaseline).toEqual(SCAN);
    const audit = await db.auditLog.findMany({ select: { action: true, actor: true, data: true } });
    expect(audit).toEqual([
      {
        action: "online.scan.reviewed",
        actor: `staff:${staff.id}`,
        data: { staffId: staff.id, coachName: shown },
      },
    ]);
  });
});

describe("saveCoachScanReviewAction: ما لا يقرؤه المخطط لا يُكتب", () => {
  it("اسم من 80 محرفًا خارج المستوى الأساسي: يُحفظ ويبقى الملف مقروءًا بقراءاته", async () => {
    expect(Array.from(ASTRAL_NAME)).toHaveLength(MAX_NAME_CODE_POINTS);
    expect(ASTRAL_NAME).toHaveLength(MAX_NAME_CODE_POINTS * 2);
    await expect(saveCoachScanReviewAction({ error: null }, form(ASTRAL_NAME))).rejects.toThrow(
      Redirected,
    );
    const meta = await storedMeta();
    expect(meta.coachScanReview?.reviewedByName).toBe(ASTRAL_NAME);
    expect(meta.bodyScanBaseline).toEqual(SCAN);
    expect(meta.gender).toBe("female");
  });

  it("اسم من 81 محرفًا: يُرفض بسببه، والملف وقراءاته كما كانت", async () => {
    const tooLong = ASTRAL_NAME + ASTRAL;
    const review = { noteAr: NOTE, reviewedByName: tooLong, reviewedAtIso: SCAN.capturedAtIso };
    // الحارس نفسه قبل الختم: ملف بهذا الاسم كان سيُقرأ فارغًا
    expect(isStorableProfileMeta({ bodyScanBaseline: SCAN, coachScanReview: review })).toBe(false);
    expect(isStorableProfileMeta({ bodyScanBaseline: SCAN })).toBe(true);

    const result = await saveCoachScanReviewAction({ error: null }, form(tooLong));
    expect(result).toEqual({ error: "online.invalid_coach_name" });
    expect(TEXT.errors["online.invalid_coach_name"]).toContain(String(MAX_NAME_CODE_POINTS));
    const meta = await storedMeta();
    expect(meta.bodyScanBaseline).toEqual(SCAN);
    expect(meta.gender).toBe("female");
    expect(meta.coachScanReview).toBeUndefined();
    expect(await db.auditLog.count()).toBe(0);
  });
});
