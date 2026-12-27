import { randomBytes } from "node:crypto";
import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createApprovedDigitalProgram,
  createTestClub,
  orderInput,
  resetCommerceTables,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type ApprovedDigitalProgram,
} from "@masar/db/test-support";
import { vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";

/**
 * مشترك يلا ستارت بجلسة وقاعدة وتشفير حقيقيين، ومحاكاة لحدود Next وحدها.
 * استدعِ `mockRuntime` قبل الاستيراد الديناميكي لأي كود خادم.
 */
const PRICE = 49_900;
const FIRST_PHONE = 900;
const KEY_BYTES = 32;
/** مفتاح بصمة الحدود، جديد لكل ملف فعدّاداته فارغة. */
const LIMIT_KEY = new Uint8Array(randomBytes(KEY_BYTES));

export class Redirected extends Error {}

export const jar = new Map<string, string>();
let connection: Db | undefined;
let offer: ApprovedDigitalProgram | undefined;
let phone = FIRST_PHONE;
let clubId = "";

export function testDb(): Db {
  if (!connection) throw new Error("openProgram first");
  return connection;
}

export function mockRuntime(): void {
  vi.doMock("@/server/db", () => ({ getDb: testDb }));
  vi.doMock("@/server/env", () => ({
    getEnv: () => ({ SITE_URL: "http://127.0.0.1:3100", ADMIN_SECRET_KEY: LIMIT_KEY }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
  vi.doMock("next/headers", () => ({
    headers: () => Promise.resolve(new Headers({ host: "127.0.0.1:3100" })),
    cookies: () =>
      Promise.resolve({
        get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
        set: (name: string, value: string) => jar.set(name, value),
        delete: (name: string) => jar.delete(name),
      }),
  }));
  vi.doMock("next/navigation", () => ({
    notFound: () => {
      throw new Error("not found");
    },
    redirect: (path: string) => {
      throw new Redirected(path);
    },
  }));
}

export function openProgram(): Promise<void> {
  return openProgramFor();
}

/** `accessDays`: 180 أو 365 حين يختبر الملف التقسيط (القرار 198). */
export async function openProgramFor(accessDays?: number): Promise<void> {
  vi.stubEnv("ONLINE_ENABLED", "yes");
  vi.stubEnv("ONLINE_PREVIEW", "");
  vi.stubEnv("ONLINE_DATA_KEYS", "");
  vi.stubEnv("ONLINE_DATA_KEY", "ab".repeat(KEY_BYTES));
  connection = createDb(testDatabaseUrl());
  await resetCommerceTables(connection);
  clubId = await createTestClub(connection, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(connection, clubId, PRICE, demoProgram, accessDays);
}

export async function closeProgram(): Promise<void> {
  vi.unstubAllEnvs();
  await resetCommerceTables(testDb());
  await testDb().$disconnect();
}

/** النادي والبرنامج المعروض كما يحتاجهما اختبار يشتري من نموذج الشراء نفسه. */
export function openedProgram() {
  if (!offer) throw new Error("openProgram first");
  return { clubId, slug: offer.program.slug, checkout: offer.checkout, priceMinor: PRICE };
}

/** طلب يلا ستارت غير مدفوع: رقمه ورمزه (قيمة كوكي الشراء) وبريده. `typedEmail`: بريد كتبه المشتري بلا إثبات. */
export async function pendingMember(typedEmail?: string) {
  if (!offer) throw new Error("openProgram first");
  jar.clear();
  phone += 1;
  const email = typedEmail ?? `member${String(phone)}@example.test`;
  const input = orderInput(offer.program.slug, PRICE, {
    buyer: testBuyer(testPhone(phone)),
    digital: { ...offer.checkout, email },
  });
  const publicToken = randomBytes(KEY_BYTES).toString("base64url");
  const { orderId } = unwrap(
    await createOrder(testDb(), { ...input, publicToken, now: new Date() }),
  );
  return { orderId, publicToken, email };
}

export async function payMember(orderId: string): Promise<void> {
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(testDb(), { orderId, payment, now: new Date(), actor: "provider" }));
}

export async function paidMember(): Promise<string> {
  const { orderId } = await pendingMember();
  await payMember(orderId);
  return orderId;
}

/** وجهة إعادة التوجيه، أو `stayed`. */
export async function target(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof Redirected) return error.message;
    throw error;
  }
  return "stayed";
}

export function form(fields: Readonly<Record<string, string>>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
