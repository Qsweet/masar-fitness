import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import {
  createOrder,
  createPaymentAttempt,
  markOrderPaid,
  markSessionOpened,
  type Db,
} from "@masar/db";
import {
  createApprovedDigitalProgram,
  createTestClub,
  orderInput,
  testBuyer,
  unwrap,
} from "@masar/db/test-support";
import type { NutritionOverride } from "@masar/domain";
import type { BrowserContext, Page } from "@playwright/test";
import { ONLINE_PURCHASE_COOKIES, ONLINE_SESSION_COOKIES } from "../src/config/brand-hosts";
import { demoProgram } from "../src/features/online/demo-program";
import { PORTAL_DATA_KEY } from "./portal-env";
import { randomIp, randomMobile } from "./payments-support";

/**
 * عدّة بوابة المشترك: طلب حقيقي مدفوع بدفعة اختبار، وملف وقياس مشفّران بمفتاح الاختبار كما يكتبهما الخادم،
 * وجلسة. لكل مشترك ناديه وبرنامجه، فتجاوز الإدارة في اختبار لا يصل مشترك اختبار آخر.
 */
const PRICE_MINOR = 49_900;
const IV_BYTES = 12;
const TOKEN_BYTES = 32;
const SESSION_MS = 3_600_000;

export const SESSION_COOKIE = ONLINE_SESSION_COOKIES.local;

/** صيغة `protect` في `server/online/vault.ts` (وحدة خادم لا تُستورد هنا): المتجه ثم الوسم ثم النص. */
function seal(value: unknown, purpose: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(PORTAL_DATA_KEY, "hex"), iv);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** يوم القياس كما يكتبه الخادم: `YYYY-MM-DD` بتوقيت الرياض. */
export function riyadhToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
}

export interface MemberSeed {
  readonly name?: string;
  /** بريد مكتوب عند الشراء؛ الافتراضي بريد جديد لكل طلب. */
  readonly email?: string;
  readonly profile?: Readonly<Record<string, unknown>> | null;
  /** هل أكّد المشترك إجاباته؟ الافتراضي نعم متى وُجد ملف. */
  readonly confirmed?: boolean;
  readonly weightKg?: number;
  /** ما ضبطه فريق البرنامج في عرض هذا المشترك. */
  readonly override?: NutritionOverride;
}

export interface Member {
  readonly orderId: string;
  readonly email: string;
  readonly name: string;
  readonly reference: string;
}

interface OrderToken {
  readonly publicToken: string;
}

/** طلب معلّق وكوكي شرائه الخام (رمز رابط الطلب)، يعرض حالته ولا يفتح الحساب. */
export async function newOrder(
  db: Db,
  seed: MemberSeed = {},
  now = new Date(),
): Promise<Member & OrderToken> {
  const clubId = await createTestClub(db, { membershipStartRule: null });
  const { program, checkout } = await createApprovedDigitalProgram(db, clubId, PRICE_MINOR, {
    ...demoProgram,
    ...(seed.override ? { targetOverride: { ...seed.override } } : {}),
  });
  const email = seed.email ?? `portal-${randomUUID()}@example.test`;
  const name = seed.name ?? "مشترك تجريبي";
  const order = orderInput(program.slug, PRICE_MINOR, {
    buyer: testBuyer(randomMobile(), name),
    digital: { ...checkout, email },
    now,
  });
  const { orderId } = unwrap(await createOrder(db, order));
  // لا يبقى برنامج اختبار معروضًا للبيع على خوادم المشاريع الأخرى؛ الطلب القائم لا يتأثر
  await db.product.update({ where: { id: program.productId }, data: { status: "archived" } });
  const { reference, publicToken } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  return { orderId, email, name, reference, publicToken };
}

/** محاولة مفتوحة عند المزوّد بدأت لحظة `now`، ولم تصل نتيجتها. */
export async function openAttempt(db: Db, orderId: string, now: Date): Promise<void> {
  const input = { orderId, provider: "test", minPaymentMinutes: 5, now };
  const { attempt } = unwrap(await createPaymentAttempt(db, { ...input, providerMode: "test" }));
  const session = { providerSessionId: attempt.id, providerStatus: "initiated" };
  unwrap(await markSessionOpened(db, { attemptId: attempt.id, ...session, now }));
}

export async function payOrder(db: Db, orderId: string): Promise<void> {
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE_MINOR,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now: new Date(), actor: "provider" }));
}

export async function weigh(db: Db, orderId: string, kg: number): Promise<void> {
  const recordedOn = riyadhToday();
  const sealedValue = seal(kg, `weight:${orderId}:${recordedOn}`);
  await db.digitalMeasure.create({ data: { orderId, recordedOn, sealedValue } });
}

export async function newMember(db: Db, seed: MemberSeed = {}): Promise<Member & OrderToken> {
  const member = await newOrder(db, seed);
  const { orderId } = member;
  await payOrder(db, orderId);
  if (seed.profile) {
    await db.digitalEnrollment.update({
      where: { orderId },
      data: {
        profile: seal(seed.profile, `profile:${orderId}`),
        profileRevision: { increment: 1 },
        surveyCompletedAt: (seed.confirmed ?? true) ? new Date() : null,
      },
    });
  }
  if (seed.weightKg !== undefined) await weigh(db, orderId, seed.weightKg);
  return member;
}

/** صف جلسة كما يكتبه `issueSessionForOrder`؛ الدخول الحقيقي بالرابط يختبره `portal-signin.spec.ts`. */
export async function newSession(db: Db, orderId: string): Promise<string> {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  await db.digitalAuthProof.create({
    data: {
      orderId,
      digest: sha256(`session:v2:${token}`),
      purpose: "session",
      expiresAt: new Date(Date.now() + SESSION_MS),
    },
  });
  return token;
}

/** كوكي الشراء كما يختمها الخادم في متصفح المشتري (`sealPurchase`). */
export async function openPurchase(page: Page, origin: string, publicToken: string): Promise<void> {
  const value = seal({ token: publicToken, issuedAt: Date.now() }, "online_purchase");
  await page.context().addCookies([{ name: ONLINE_PURCHASE_COOKIES.local, value, url: origin }]);
}

/** عنوان عشوائي، فلا تتراكم حدود المحاولات بين الاختبارات. */
export async function freshIp(context: BrowserContext): Promise<void> {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
}

export async function openSession(page: Page, origin: string, token: string): Promise<void> {
  await page.context().addCookies([{ name: SESSION_COOKIE, value: token, url: origin }]);
}

/** مشترك جديد بجلسة في متصفح الاختبار. */
export async function signedInMember(
  page: Page,
  db: Db,
  origin: string,
  seed: MemberSeed = {},
): Promise<Member> {
  const member = await newMember(db, seed);
  await freshIp(page.context());
  await openSession(page, origin, await newSession(db, member.orderId));
  return member;
}
