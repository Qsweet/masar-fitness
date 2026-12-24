import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import { MAN } from "@/test/health-screening-fixtures";
import {
  closeProgram,
  form,
  mockRuntime,
  openProgram,
  paidMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** EA-064: زر «أعد المحاولة» آمن لأن الخادم يكتب على رقم الجولة نفسه، ولو وصل الطلب الأول وضاع رده. */
mockRuntime();
const { issueSessionForOrder } = await import("./auth");
const { activityAction } = await import("./portal-actions");
const { logWorkoutSetInstantAction } = await import("./twin-actions");
const { protect } = await import("./vault");

const KEY = demoProgram.sessions[0]?.key ?? "";
const SET = { activityKey: KEY, blockIndex: 0, setNumber: 1, reps: 10, weightKg: 42.5, rpe: 8 };
let orderId = "";

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(async () => {
  orderId = await paidMember();
  await issueSessionForOrder(orderId);
  await testDb().digitalEnrollment.update({
    where: { orderId },
    data: { profile: protect(MAN, `profile:${orderId}`), surveyCompletedAt: new Date() },
  });
  await target(activityAction(form({ key: KEY, mode: "start" })));
});

const rows = () => testDb().digitalWorkoutSet.findMany({ where: { orderId } });

it("الجولة نفسها مرتين بالتتابع ثم خمسًا معًا: صف واحد بالقيم نفسها", async () => {
  expect((await logWorkoutSetInstantAction(SET)).ok).toBe(true);
  expect((await logWorkoutSetInstantAction(SET)).ok).toBe(true);
  const replays = await Promise.all(
    Array.from({ length: 5 }, () => logWorkoutSetInstantAction(SET)),
  );
  expect(replays.every(({ ok }) => ok)).toBe(true);
  expect(await rows()).toEqual([
    expect.objectContaining({ blockIndex: 0, setNumber: 1, reps: 10, weightTenths: 425, rpe: 8 }),
  ]);
});

it("جولة لجلسة انتهت: رفض صريح بلا كتابة، فتبقى عند المشترك «لم تُحفظ»", async () => {
  await target(activityAction(form({ key: KEY, mode: "finish" })));
  expect((await logWorkoutSetInstantAction(SET)).ok).toBe(false);
  expect(await rows()).toEqual([]);
});
