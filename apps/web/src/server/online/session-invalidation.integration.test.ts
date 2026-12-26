import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openProgram,
  paidMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** إبطال الجلسات القائمة عند النشر (القرار 149): جملة الترحيل نفسها على قاعدة حقيقية. */
mockRuntime();
// الإرسال يجري بعد الرد (`after`)، فيُجمع هنا ويُنتظر قبل قراءة ما أُرسل.
const deferred: Promise<void>[] = [];
vi.doMock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    deferred.push(task());
  },
}));
const flushDeferred = () => Promise.all(deferred.splice(0));
vi.doMock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.1") }));
// المحدِّد المشترك له اختباراته؛ هنا يُختبر الترحيل وحده.
vi.doMock("./throttle", () => ({
  allowSignInLink: () => Promise.resolve("allowed"),
  allowSignInClaim: () => Promise.resolve("allowed"),
}));

const { claimSession, clearSession, currentEnrollment, issueSessionForOrder } =
  await import("./auth");
const { emailLinkDigest, issueClaim } = await import("./claims");
const { activate, sendSignIn } = await import("./auth-actions");
const { digestToken, randomToken } = await import("./vault");

const SESSION_COOKIE = "masar_online_session";
const HOUR_MS = 3_600_000;
const SQL = readFileSync(
  fileURLToPath(
    new URL(
      "../../../../../packages/db/prisma/migrations/20261226150000_invalidate_online_sessions/migration.sql",
      import.meta.url,
    ),
  ),
  "utf8",
);
/** جمل الترحيل بلا تعليقات ولا حدود المعاملة ومهلة القفل. */
const STATEMENTS = SQL.replaceAll(/^--.*$/gmu, "")
  .split(";")
  .map((statement) => statement.trim())
  .filter((statement) => statement !== "" && !/^(BEGIN|COMMIT|SET LOCAL)/u.test(statement));

let orderId = "";

beforeAll(async () => {
  await openProgram();
  vi.stubEnv("ONLINE_MAIL_URL", "https://mail.example.test/send");
  vi.stubEnv("ONLINE_MAIL_TOKEN", "fixture");
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await closeProgram();
});
beforeEach(async () => {
  orderId = await paidMember();
  jar.clear();
});

async function migrate(): Promise<void> {
  for (const statement of STATEMENTS) await testDb().$executeRawUnsafe(statement);
}

/** جلسة كما كتبها الكود السابق: بصمة الرمز نفسه بلا نطاق. */
async function oldImageSession(): Promise<void> {
  const token = randomToken();
  await testDb().digitalAuthProof.create({
    data: {
      digest: digestToken(token),
      orderId,
      purpose: "session",
      expiresAt: new Date(Date.now() + HOUR_MS),
    },
  });
  jar.set(SESSION_COOKIE, token);
}

function email(): Promise<string> {
  return testDb()
    .digitalEnrollment.findUniqueOrThrow({ where: { orderId }, select: { email: true } })
    .then((row) => row.email);
}

describe("ترحيل إبطال جلسات يلا ستارت", () => {
  it("جملة واحدة: تحديث على جدول واحد، بلا حذف", () => {
    expect(STATEMENTS).toHaveLength(1);
    expect(STATEMENTS[0]).toMatch(/^UPDATE "digital_auth_proofs"/u);
  });

  it("جلسة كانت صالحة قبله تُرفض بعده، وصفها باقٍ", async () => {
    await issueSessionForOrder(orderId);
    expect((await currentEnrollment())?.orderId).toBe(orderId);
    await migrate();
    expect(await currentEnrollment()).toBeNull();
    const rows = await testDb().digitalAuthProof.findMany({ where: { orderId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.consumedAt).toEqual(rows[0]?.expiresAt);
  });

  it("رابط دخول معلّق لا يُمس ويعمل بعده", async () => {
    const token = (await issueClaim(await email())) ?? "";
    const where = { digest: emailLinkDigest(token) };
    const before = await testDb().digitalAuthProof.findUniqueOrThrow({ where });
    await migrate();
    expect(await testDb().digitalAuthProof.findUniqueOrThrow({ where })).toEqual(before);
    expect(await claimSession(token)).toBe(true);
    expect((await currentEnrollment())?.orderId).toBe(orderId);
  });

  it("الدخول بالبريد بعده: رسالة، ثم جلسة تعمل", async () => {
    await issueSessionForOrder(orderId);
    await migrate();
    jar.clear();
    const bodies: string[] = [];
    vi.stubGlobal("fetch", (_url: string, init: { body: string }) => {
      bodies.push(init.body);
      return Promise.resolve(new Response(null, { status: 200 }));
    });
    expect(await target(sendSignIn(form({ email: await email() })))).toContain("notice=sent");
    await flushDeferred();
    const proof = /activate#([\w-]{43})/u.exec(bodies[0] ?? "")?.[1] ?? "";
    expect(await target(activate(form({ proof })))).toBe("/online/today");
    expect((await currentEnrollment())?.orderId).toBe(orderId);
  });
});

it("الخروج يحذف صف الجلسة الجديدة نفسها", async () => {
  await issueSessionForOrder(orderId);
  await clearSession();
  expect(await testDb().digitalAuthProof.count({ where: { orderId } })).toBe(0);
});

describe("جلسة أصدرتها الصورة القديمة بين الترحيل والتبديل", () => {
  it("لا يقبلها الكود الجديد ولو لم تنته", async () => {
    await migrate();
    await oldImageSession();
    expect(await currentEnrollment()).toBeNull();
  });
});
