import { randomUUID } from "node:crypto";
import type * as Database from "@masar/db";
import { createTestStaff } from "@masar/db/test-support";
import { afterAll, beforeAll, beforeEach, expect, vi } from "vitest";
import type * as Throttle from "@/server/online/throttle";
import { MAN } from "./health-screening-fixtures";
import { publishLegalPages } from "./legal-publisher";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openedProgram,
  openProgram,
  target,
  testDb,
} from "./online-member-harness";

/**
 * عدّة اختبارات التجربة المجانية (القرار 184): قاعدة وتشفير وإعداد منشور حقيقية، والبريد يُلتقط من `fetch`. البرنامج
 * ثلاثة تمارين، والتجربة يومان: فالثالث هو المقفل.
 */
export const MAIL_URL = "https://mail.example.test/send";
export const DAYS = 2;
export const DAY_MS = 86_400_000;
export const HOME = "/online/trial";
const deferred: Promise<void>[] = [];
/** `real`: المحدِّد نفسه على القاعدة، من عنوان `ip`. */
export const throttle = { value: "allowed", ip: "127.0.0.1" };
let staffId = "";

export interface SentMail {
  readonly template: string;
  readonly email: string;
  readonly subject: string;
  readonly html: string;
}
export const sent: SentMail[] = [];

mockRuntime();
// نادي الموقع هو الأقدم في القاعدة، وقد يسبقه نادٍ تركه ملف آخر بإصدار لا يُحذف: الموقع هنا نادي هذا الملف
vi.doMock("@masar/db", async (original) => ({
  ...(await original<typeof Database>()),
  oldestClubId: () => Promise.resolve(openedProgram().clubId),
}));
vi.doMock("@/server/checkout/throttle", () => ({ requestIp: () => Promise.resolve(throttle.ip) }));
const limits = await vi.importActual<typeof Throttle>("@/server/online/throttle");
vi.doMock("@/server/online/throttle", () => ({
  allowTrialLink: (ip: string, email: string) =>
    throttle.value === "real" ? limits.allowTrialLink(ip, email) : Promise.resolve(throttle.value),
  allowSignInClaim: () => Promise.resolve("allowed"),
}));
vi.doMock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    deferred.push(task());
  },
}));

export const actions = await import("@/server/online/trial/actions");
const { requireOpenTrial } = await import("@/server/online/trial/session");
const { readTrial } = await import("@/server/online/trial/portal");
const { protect } = await import("@/server/online/vault");

export const publish = (value: { enabled: boolean; days: string; meals: boolean }) =>
  publishLegalPages(
    { db: testDb(), clubId: openedProgram().clubId, staffId },
    { "yalla.trial": value },
  );
export const turnOn = () => publish({ enabled: true, days: String(DAYS), meals: true });
export const newEmail = () => `trial-${randomUUID()}@example.test`;

export async function request(email: string, extra: Readonly<Record<string, string>> = {}) {
  const path = await target(actions.requestTrial(form({ email, adult: "yes", ...extra })));
  await Promise.all(deferred.splice(0));
  return path;
}
export const mailsTo = (email: string) => sent.filter((mail) => mail.email === email);
export const tokenIn = (mail: SentMail | undefined) =>
  /#([\w-]{43})"/u.exec(mail?.html ?? "")?.[1] ?? "";
export const open = (proof: string, extra: Readonly<Record<string, string>> = {}) =>
  target(actions.openTrial(form({ proof, ...extra })));

/** تجربة بدأت الآن في متصفح جديد. `extra`: ما أُشير في صفحة الفتح. */
export async function started(email = newEmail(), extra: Readonly<Record<string, string>> = {}) {
  jar.clear();
  await request(email);
  expect(await open(tokenIn(mailsTo(email).at(-1)), extra)).toBe(HOME);
  return trialOf(email);
}
export const trialOf = (email: string) =>
  testDb().digitalTrial.findUniqueOrThrow({
    where: { email },
    include: { activity: true, sets: true, mails: { orderBy: { kind: "asc" } } },
  });

export async function answer(id: string, answers: object) {
  await testDb().digitalTrial.update({
    where: { id },
    data: {
      profile: protect(answers, `profile:${id}`),
      profileRevision: { increment: 1 },
      surveyCompletedAt: new Date(),
    },
  });
}
export const portal = async () => readTrial(await requireOpenTrial());
export const activity = (key: string, mode = "start") =>
  target(actions.trialActivity(form({ key, mode })));
/** البدء والنهاية معًا إلى الماضي: القاعدة تمنع تغيير المدة، فيُنقل الصف بمحفّزه معطلًا. */
export async function shift(id: string, ms: number) {
  await testDb().$transaction([
    testDb().$executeRaw`SET LOCAL session_replication_role = replica`,
    testDb()
      .$executeRaw`UPDATE digital_trials SET started_at = started_at - ${ms}::int * interval '1 ms',
      expires_at = expires_at - ${ms}::int * interval '1 ms' WHERE id = ${id}::uuid`,
  ]);
}
export const trained = async (id: string) => {
  await answer(id, MAN);
  await activity("foundations");
  await target(
    actions.saveTrialSet({
      activityKey: "foundations",
      blockIndex: 1,
      setNumber: 1,
      reps: 10,
      weightKg: 12.5,
      rpe: 7,
    }),
  );
  await activity("foundations", "finish");
};

/** تُستدعى مرة في كل ملف: البرنامج والبريد، ثم التجربة مفعّلة قبل كل اختبار. */
export function prepareTrials(): void {
  beforeAll(async () => {
    vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
    vi.stubEnv("ONLINE_MAIL_TOKEN", "test-token");
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string) as SentMail);
      return Promise.resolve(new Response(null, { status: 200 }));
    });
    await openProgram();
    staffId = (await createTestStaff(testDb(), openedProgram().clubId)).id;
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await closeProgram();
  });
  beforeEach(async () => {
    jar.clear();
    sent.length = 0;
    Object.assign(throttle, { value: "allowed", ip: "127.0.0.1" });
    vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
    await turnOn();
  });
}
