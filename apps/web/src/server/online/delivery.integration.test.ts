import {
  createDb,
  createOrder,
  getOrderDetail,
  markOrderPaid,
  sweepDigitalDeliveries,
  type Db,
} from "@masar/db";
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
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { demoProgram } from "@/features/online/demo-program";

/**
 * رسالة تفعيل يلا ستارت من الدفع إلى المستقبِل (EA-017، EA-047) على قاعدة حقيقية. `fetch` مستبدل: عنوان
 * البريد يجب أن يكون https، ولا مزوّد حقيقي. لا مخطط للمستقبِل في المستودع، فالعقد هو ما يرسله نموذج الدخول
 * القائم: يُقارن الجسمان، ثم يُستهلك الرابط بالدالة التي تستهلكه في الموقع.
 */
const PRICE = 49_900;
const SITE_URL = "https://shop.example.test";
const MAIL_URL = "https://mail.example.test/send";
const RESEND_URL = "https://api.resend.com/emails";
const DISPATCHERS = 4;

const jar = new Map<string, string>();
let db: Db;
let clubId = "";
let offer: ApprovedDigitalProgram;
let phone = 500;

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL }) }));
vi.mock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("127.0.0.1") }));
// المحدِّد المشترك له اختباراته؛ هنا يُقارن جسم الرسالتين.
vi.mock("./throttle", () => ({
  allowSignInLink: () => Promise.resolve("allowed"),
  allowSignInClaim: () => Promise.resolve("allowed"),
}));
// نموذج الدخول يرسل بعد الرد (`after`)، فيُنتظر قبل قراءة ما أُرسل.
const deferred: Promise<void>[] = [];
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    deferred.push(task());
  },
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ host: new URL(SITE_URL).host })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
      set: (name: string, value: string) => jar.set(name, value),
    }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const accepted = () => Promise.resolve(new Response(null, { status: 200 }));

const { runDigitalDispatch } = await import("./delivery");
const { sendSignIn } = await import("./auth-actions");
const { claimSession } = await import("./auth");
const { CLAIM_MINUTES, issueClaim } = await import("./claims");

const signInSchema = z.strictObject({
  template: z.literal("masar_online_sign_in"),
  email: z.email(),
  url: z.url(),
});
const resendSchema = z.strictObject({
  from: z.string().min(1),
  to: z.array(z.email()).length(1),
  subject: z.string().min(1),
  html: z.string().min(1),
});

function sentBody(index = 0): unknown {
  const body = fetchMock.mock.calls[index]?.[1].body;
  return typeof body === "string" ? JSON.parse(body) : undefined;
}

async function paidProgram(): Promise<{ orderId: string; email: string }> {
  phone += 1;
  const now = new Date();
  const email = `member${String(phone)}@example.test`;
  const input = orderInput(offer.program.slug, PRICE, {
    buyer: testBuyer(testPhone(phone)),
    digital: { ...offer.checkout, email },
    now,
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, now, actor: "provider" }));
  return { orderId, email };
}

const row = (orderId: string, target = "activation") =>
  db.digitalDelivery.findUniqueOrThrow({ where: { orderId_target: { orderId, target } } });

const makeDue = () => db.digitalDelivery.updateMany({ data: { nextAttemptAt: new Date(0) } });

function tokenOf(url: string): string {
  const [base, token] = url.split("#");
  expect(base).toBe(`${SITE_URL}/online/activate`);
  return token ?? "";
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db, { membershipStartRule: null });
  offer = await createApprovedDigitalProgram(db, clubId, PRICE, demoProgram);
});

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE digital_delivery`;
  vi.unstubAllEnvs();
  vi.stubEnv("ONLINE_ENABLED", "yes");
  vi.stubEnv("ONLINE_PREVIEW", "");
  vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
  vi.stubEnv("ONLINE_MAIL_TOKEN", "mail-token");
  fetchMock.mockReset().mockImplementation(accepted);
  vi.stubGlobal("fetch", fetchMock);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("رسالة التفعيل", () => {
  it("المستقبِل العام: قالب الدخول بالحقول نفسها، والرابط يفتح جلسة المشتري مرة واحدة", async () => {
    const { orderId, email } = await paidProgram();
    expect(await runDigitalDispatch()).toEqual({
      targets: ["activation"],
      ...{ sent: 1, retry: 0, review: 0, skipped: 0, expired: 0 },
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(MAIL_URL);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer mail-token");
    const message = signInSchema.parse(sentBody());
    expect(message.email).toBe(email);
    expect(await row(orderId)).toMatchObject({ state: "received", attempts: 1 });
    const token = tokenOf(message.url);
    expect(await claimSession(token)).toBe(true);
    expect(await claimSession(token)).toBe(false);
    const session = await db.digitalAuthProof.findFirst({ where: { orderId, purpose: "session" } });
    expect(session).not.toBeNull();
  });

  it.each([MAIL_URL, RESEND_URL])("جسم العامل هو جسم نموذج الدخول نفسه (%s)", async (mailUrl) => {
    vi.stubEnv("ONLINE_MAIL_URL", mailUrl);
    const { email } = await paidProgram();
    await runDigitalDispatch();
    const form = new FormData();
    form.set("email", email);
    await expect(sendSignIn(form)).rejects.toThrow("redirect:/online/sign-in?notice=sent");
    await Promise.all(deferred.splice(0));
    const [worker, page] = [sentBody(0), sentBody(1)];
    (mailUrl === RESEND_URL ? resendSchema : signInSchema).parse(worker);
    const masked = (body: unknown) => JSON.stringify(body).replace(/#[\w-]{43}/u, "#token");
    expect(masked(worker)).toBe(masked(page));
    const headers = (index: number) => fetchMock.mock.calls[index]?.[1].headers;
    expect(headers(0)).toEqual(headers(1));
  });

  it("رسالة Resend تذكر صلاحية الرابط وصفحة طلب رابط جديد", async () => {
    vi.stubEnv("ONLINE_MAIL_URL", RESEND_URL);
    await paidProgram();
    await runDigitalDispatch();
    const { html } = resendSchema.parse(sentBody());
    expect(html).toContain(`صالح ${String(CLAIM_MINUTES)} دقيقة`);
    expect(html).toContain(`href="${SITE_URL}/online/sign-in"`);
    expect(html).not.toMatch(/[{}]/);
  });

  it("عمّال متزامنون: رسالة واحدة، ورابط طلبه العميل قبلها يبقى صالحًا", async () => {
    const { email } = await paidProgram();
    const requested = await issueClaim(email);
    await Promise.all(Array.from({ length: DISPATCHERS }, () => runDigitalDispatch()));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await claimSession(requested ?? "")).toBe(true);
  });

  it("رفض صريح: يُعاد في موعده برابط جديد حتى ينجح مرة", async () => {
    const { orderId } = await paidProgram();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect(await runDigitalDispatch()).toMatchObject({ sent: 0, retry: 1 });
    expect(await runDigitalDispatch()).toMatchObject({ sent: 0, retry: 0 });
    await makeDue();
    expect(await runDigitalDispatch()).toMatchObject({ sent: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await row(orderId)).toMatchObject({ state: "received", attempts: 2, lastReason: null });
  });

  it("ست رفضات: مراجعة ظاهرة للموظف في صفحة الطلب", async () => {
    const { orderId } = await paidProgram();
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 422 })));
    for (let index = 0; index < 7; index += 1) {
      await runDigitalDispatch();
      await makeDue();
    }
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(await row(orderId)).toMatchObject({ state: "review", lastReason: "http_422" });
    const detail = await getOrderDetail(db, clubId, orderId, new Date());
    expect(detail?.messages).toContainEqual(
      expect.objectContaining({ kind: "activation", state: "failed", attempts: 6 }),
    );
  });

  it("مهلة: ربما وصلت، فلا تُعاد", async () => {
    const { orderId } = await paidProgram();
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await runDigitalDispatch()).toMatchObject({ review: 1 });
    await makeDue();
    await runDigitalDispatch();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const detail = await getOrderDetail(db, clubId, orderId, new Date());
    expect(detail?.messages).toContainEqual(
      expect.objectContaining({ kind: "activation", state: "possibly_delivered" }),
    );
  });

  it("502: ربما سُلّمت، فلا تُعاد", async () => {
    const { orderId } = await paidProgram();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 502 }));
    expect(await runDigitalDispatch()).toMatchObject({ retry: 0, review: 1 });
    await makeDue();
    await runDigitalDispatch();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await row(orderId)).toMatchObject({ state: "review", lastReason: "http_502" });
  });

  it("انقضى الحجز أثناء الإرسال: الملخص لا يقول «أُرسلت» والصف في المراجعة", async () => {
    const { orderId } = await paidProgram();
    fetchMock.mockImplementationOnce(async () => {
      await sweepDigitalDeliveries(db, new Date(Date.now() + 10 * 60_000));
      return new Response(null, { status: 200 });
    });
    expect(await runDigitalDispatch()).toMatchObject({ sent: 0, expired: 1 });
    expect(await row(orderId)).toMatchObject({ state: "review", lastReason: "interrupted" });
  });

  it("طلب استُرد قبل الإرسال: لا رسالة ولا مراجعة", async () => {
    const { orderId } = await paidProgram();
    await db.$executeRaw`UPDATE orders SET status = 'refunded', refunded_at = now() WHERE id = ${orderId}::uuid`;
    expect(await runDigitalDispatch()).toMatchObject({ skipped: 1, review: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await row(orderId)).state).toBe("skipped");
  });

  it("بريد غير مضبوط أو يلا ستارت مغلقة: تنتظر بلا محاولة محسوبة", async () => {
    const { orderId } = await paidProgram();
    vi.stubEnv("ONLINE_MAIL_TOKEN", "");
    expect((await runDigitalDispatch()).targets).toEqual([]);
    vi.stubEnv("ONLINE_MAIL_TOKEN", "mail-token");
    vi.stubEnv("ONLINE_ENABLED", "");
    expect((await runDigitalDispatch()).targets).toEqual([]);
    expect(await row(orderId)).toMatchObject({ state: "pending", attempts: 0 });
  });
});

describe("الطابور", () => {
  it("22 صفًا أقدم لهدفين غير مضبوطين لا تحجب رسالة التفعيل، ولا تُمس", async () => {
    const { orderId } = await paidProgram();
    const others = await Promise.all(Array.from({ length: 10 }, () => paidProgram()));
    await db.digitalDelivery.updateMany({
      where: { target: { not: "activation" } },
      data: { updatedAt: new Date(0), nextAttemptAt: new Date(0) },
    });
    expect(await runDigitalDispatch()).toMatchObject({ sent: others.length + 1 });
    expect(await row(orderId, "daftra")).toMatchObject({ state: "pending", attempts: 0 });
  });

  it("نادارو المضبوط يستلم جسمه القديم ومفتاح منع التكرار", async () => {
    vi.stubEnv("ONLINE_MAIL_TOKEN", "");
    vi.stubEnv("NADARO_WEBHOOK_URL", "https://nadaro.example.test/hook");
    vi.stubEnv("NADARO_WEBHOOK_TOKEN", "nadaro-token");
    const { orderId } = await paidProgram();
    expect(await runDigitalDispatch()).toMatchObject({ targets: ["nadaro"], sent: 1 });
    expect(sentBody()).toEqual({ orderId, target: "nadaro" });
    const headers = new Headers(fetchMock.mock.calls[0]?.[1].headers);
    expect(headers.get("Idempotency-Key")).toBe(`digital_delivery:${orderId}:nadaro`);
  });

  it("صف تركه العامل القديم `sending`: إلى المراجعة بلا رسالة", async () => {
    const stuck = await paidProgram();
    await db.$executeRaw`UPDATE digital_delivery SET state = 'sending', updated_at = ${new Date(0)}
      WHERE order_id = ${stuck.orderId}::uuid AND target = 'activation'`;
    expect(await runDigitalDispatch()).toMatchObject({ sent: 0, review: 1 });
    expect(await row(stuck.orderId)).toMatchObject({ state: "review", lastReason: "interrupted" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("مفاتيح نادارو ودفترة ضُبطت بعد أكثر من يوم: التاريخ لا يُدفع إليهما ولا إلى العميل", async () => {
    vi.stubEnv("NADARO_WEBHOOK_URL", "https://nadaro.example.test/hook");
    vi.stubEnv("NADARO_WEBHOOK_TOKEN", "nadaro-token");
    vi.stubEnv("DAFTRA_WEBHOOK_URL", "https://daftra.example.test/hook");
    vi.stubEnv("DAFTRA_WEBHOOK_TOKEN", "daftra-token");
    const old = await paidProgram();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 25 * 3_600_000 });
    try {
      expect(await runDigitalDispatch()).toMatchObject({ sent: 0, review: 3 });
    } finally {
      vi.useRealTimers();
    }
    for (const target of ["activation", "nadaro", "daftra"]) {
      const stored = await row(old.orderId, target);
      expect(stored).toMatchObject({ state: "review", attempts: 0, lastReason: "too_old" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
