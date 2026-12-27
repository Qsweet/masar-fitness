/**
 * عدّة اختبارات المواعيد التلقائية (القرار 189): نادٍ وباقة ومدرب إعداده مشغّل، وأفعال اللوحة عليه. الثلاثاء 12
 * يناير 2027، العاشرة صباحًا في الرياض. قيم اختبار.
 */
import type { MinuteWindow, ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { createDb, type Db } from "../client";
import {
  bookServiceSlot,
  saveServiceCoach,
  setCoachAutoSlots,
  setCoachWeeklyHours,
  syncCoachSlots,
} from "../services";
import { createTestClub, type TestProduct } from "./commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./commerce-orders";
import { resetCommerceTables } from "./reset-database";
import {
  buyService,
  createServiceProduct,
  TEST_PUBLISHED_HOURS,
  TEST_STAFF_ACTOR,
} from "./service-fixtures";

export const NOW = new Date("2027-01-12T07:00:00Z");
const PAID_AT = new Date("2027-01-12T06:00:00Z");
export const FRIDAY = 5;
export const HOUR_MS = 3_600_000;
export const MORNING = { startMinute: 480, endMinute: 1020 };
export const EVENING = { startMinute: 960, endMinute: 1500 };
export const LATE_MORNING = { startMinute: 600, endMinute: 1140 };
/** 26 يومًا بلا الجمعة في ثلاثين يومًا، تسعة مواعيد في اليوم؛ ومن اليوم الأول مضت ثلاثة (8 و9 و10). */
const WORKDAYS = 26;
const DAILY = 9;
const PAST_TODAY = 3;
export const MONTH = WORKDAYS * DAILY - PAST_TODAY;
const CLIENTS = 4;
const PRICE = 65_000;
const SESSION_MINUTES = 60;
const DAYS_PER_WEEK = 7;
export const staff = { actor: TEST_STAFF_ACTOR, now: NOW } as const;
const TERMS: ServiceOfferTerms = {
  category: "personal_training",
  package: { kind: "sessions", sessions: 6 },
  validityDays: 60,
  sessionMinutes: 60,
  private: true,
};

export let db: Db;
export let clients: Db[];
export let clubId: string;
export let coachId: string;
let pack: TestProduct;
let phone = 300;

/** يُستدعى مرة في رأس ملف الاختبار. */
export function useAutoSlotsClub(): void {
  beforeAll(() => {
    db = createDb(testDatabaseUrl());
    clients = createDbClients(CLIENTS);
  });
  beforeEach(async () => {
    await resetCommerceTables(db);
    clubId = await createTestClub(db);
    pack = await createServiceProduct(db, clubId, PRICE, TERMS);
    coachId = await newCoach("مدرب ألف");
  });
  afterAll(async () => {
    await disconnectAll(clients);
    await resetCommerceTables(db);
    await db.$disconnect();
  });
}

export const riyadh = (text: string) => new Date(`2027-01-${text}:00+03:00`);

export async function hoursOf(id: string, window: MinuteWindow, now = NOW) {
  const windows = Array.from({ length: DAYS_PER_WEEK }, (_, weekday) => weekday)
    .filter((weekday) => weekday !== FRIDAY)
    .map((weekday) => ({ weekday, ...window }));
  unwrap(await setCoachWeeklyHours(db, { ...staff, now, clubId, coachId: id, windows }));
}

export async function newCoach(name: string, window: MinuteWindow = MORNING): Promise<string> {
  const created = unwrap(
    await saveServiceCoach(db, {
      ...staff,
      clubId,
      name: { ar: name, en: name },
      category: "personal_training",
      active: true,
    }),
  );
  await hoursOf(created.coachId, window);
  await setting(created.coachId, true);
  return created.coachId;
}

export async function setting(
  id: string,
  enabled: boolean,
  minutes = SESSION_MINUTES,
  capacity = 1,
) {
  const value = { enabled, minutes, capacity };
  unwrap(await setCoachAutoSlots(db, { ...staff, clubId, coachId: id, setting: value }));
}

export const syncInput = (id = coachId, now = NOW) =>
  ({
    clubId,
    coachId: id,
    facilityHours: TEST_PUBLISHED_HOURS,
    actor: TEST_STAFF_ACTOR,
    now,
  }) as const;
export const sync = async (id = coachId, client = db, now = NOW) =>
  unwrap(await syncCoachSlots(client, syncInput(id, now)));

export const open = (id = coachId) =>
  db.serviceSlot.findMany({
    where: { coachId: id, status: "open" },
    orderBy: { startsAt: "asc" },
  });

export async function slotAt(text: string, id = coachId): Promise<string> {
  const row = await db.serviceSlot.findFirstOrThrow({
    where: { coachId: id, startsAt: riyadh(text), status: "open" },
  });
  return row.id;
}

/** باقة مدفوعة لعميل جديد؛ منفصلة عن الحجز لمن يسابق به كتابة أخرى. */
export async function buy(): Promise<string> {
  phone += 1;
  return (await buyService(db, pack, testPhone(phone), PAID_AT)).entitlementId;
}

export const book = async (slotId: string, client = db) => bookWith(await buy(), slotId, client);

export function bookWith(entitlementId: string, slotId: string, client = db) {
  return bookServiceSlot(client, {
    clubId,
    entitlementId,
    slotId,
    facilityHours: TEST_PUBLISHED_HOURS,
    by: { kind: "staff", actor: TEST_STAFF_ACTOR },
    now: NOW,
  });
}

export const audits = (action: string) => db.auditLog.findMany({ where: { clubId, action } });
