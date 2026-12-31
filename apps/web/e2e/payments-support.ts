import { createCustomerSession, createDb, ensureVerifiedCustomer, type Db } from "@masar/db";
import { testBuyer } from "@masar/db/test-support";
import {
  expect,
  type APIResponse,
  type BrowserContext,
  type Page,
  type Route,
} from "@playwright/test";
import { FAKE_WEBHOOK_SECRET } from "./payments-env";

/**
 * عدّة اختبارات الدفع في المتصفح: إنشاء طلب عبر الواجهة، وقراءة أثره من قاعدة الاختبار نفسها التي
 * يكتب فيها الخادم (الاشتراك مرة واحدة، والحوادث)، وإرسال إشعار بشكل مزوّد الاختبار.
 */
export const ORDER_URL = /\/checkout\/orders\/[A-Za-z0-9_-]{43}$/;
export const DEMO_URL = /\/checkout\/demo-pay\/fake_s_[0-9a-f-]{36}$/;
const WEBHOOK_PATH = "/api/payments/webhooks/fake";

export function testDb(): Db {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("اختبارات الدفع تحتاج DATABASE_URL لقاعدة الاختبار التي يعمل عليها الخادم");
  }
  return createDb(url);
}

const MOBILE_SUFFIX_DIGITS = 8;
const MAX_OCTET = 254;
const DECIMAL_BASE = 10;

export function randomMobile(): string {
  const suffix = Math.floor(Math.random() * DECIMAL_BASE ** MOBILE_SUFFIX_DIGITS);
  return `05${String(suffix).padStart(MOBILE_SUFFIX_DIGITS, "0")}`;
}

export function randomIp(): string {
  const octet = () => String(Math.floor(Math.random() * MAX_OCTET) + 1);
  return `10.${octet()}.${octet()}.${octet()}`;
}

export interface PlacedOrder {
  readonly reference: string;
  readonly orderPath: string;
  readonly orderId: string;
}

export const BUYER_LABELS = {
  "": { name: "الاسم", mobile: "رقم الجوال", email: "البريد الإلكتروني" },
  "/en": { name: "Name", mobile: "Mobile number", email: "Email address" },
} as const;
export type Prefix = keyof typeof BUYER_LABELS;

/** يملأ الحقول الثلاثة في صفحة الشراء المفتوحة. */
export async function fillBuyer(page: Page, prefix: Prefix, mobile: string): Promise<void> {
  const labels = BUYER_LABELS[prefix];
  await page.getByLabel(labels.name, { exact: true }).fill("عميل الدفع");
  await page.getByLabel(labels.mobile, { exact: true }).fill(mobile);
  await page.getByLabel(labels.email, { exact: true }).fill("buyer@example.com");
}

/** الطلب الذي فُتحت له جلسة مزوّد الاختبار المعروضة الآن: من محاولته في قاعدة الاختبار. */
export async function orderOfDemoPage(page: Page, db: Db): Promise<PlacedOrder> {
  await expect(page).toHaveURL(DEMO_URL);
  const sessionId = (await page.getByTestId("demo-session").getAttribute("data-session")) ?? "";
  const attempt = await db.paymentAttempt.findFirstOrThrow({
    where: { providerSessionId: sessionId },
    include: { order: true },
  });
  const prefix = new URL(page.url()).pathname.startsWith("/en/") ? "/en" : "";
  return {
    reference: attempt.order.reference,
    orderPath: `${prefix}/checkout/orders/${attempt.order.publicToken}`,
    orderId: attempt.order.id,
  };
}

/**
 * صفحة الدفع الواحدة (القرار 176): يملأ بيانات اشتراك الثلاثة أشهر في بيانات المعاينة (699 ر.س) ويرسل
 * النموذج، فيُنشأ الطلب ويبدأ دفعه في الإجراء نفسه، ويقف على صفحة مزوّد الاختبار.
 */
export async function placeOrder(page: Page, db: Db, prefix: Prefix = ""): Promise<PlacedOrder> {
  await page.goto(`${prefix}/checkout/three-months`);
  await fillBuyer(page, prefix, randomMobile());
  // Enter إرسال ضمني حقيقي للنموذج، ويعمل وJavaScript معطَّل (فحص الثبات قبل النقر لا يعمل بلاه)
  await page.getByLabel(BUYER_LABELS[prefix].mobile, { exact: true }).press("Enter");
  return orderOfDemoPage(page, db);
}

/**
 * يقف على صفحة الدفع التجريبية ويرجع معرّف جلستها. بعد `placeOrder` هو عليها أصلًا؛ ومن صفحة الطلب
 * (إعادة المحاولة والاستعادة) يضغط «ادفع الآن».
 */
export async function openDemoPay(page: Page): Promise<string> {
  if (!DEMO_URL.test(page.url())) {
    await page.getByTestId("pay-now").click();
  }
  await expect(page).toHaveURL(DEMO_URL);
  return (await page.getByTestId("demo-session").getAttribute("data-session")) ?? "";
}

/** معرّف أول دفعة على جلسة مزوّد الاختبار (حتمي من معرّف المحاولة). */
export function firstPaymentId(sessionId: string): string {
  return `${sessionId.replace("fake_s_", "fake_p_")}_1`;
}

export function sendWebhook(
  page: Page,
  sessionId: string,
  overrides: Record<string, unknown> = {},
): Promise<APIResponse> {
  return page.request.post(WEBHOOK_PATH, {
    data: {
      secret: FAKE_WEBHOOK_SECRET,
      event_id: `e2e-${sessionId}`,
      session_id: sessionId,
      payment_id: firstPaymentId(sessionId),
      ...overrides,
    },
  });
}

export interface OrderFacts {
  readonly status: string;
  readonly memberships: number;
  readonly paymentVerified: number;
  readonly attempts: readonly { status: string; settlementResult: string | null }[];
  readonly incidents: readonly string[];
}

export async function orderFacts(db: Db, orderId: string): Promise<OrderFacts> {
  const [order, memberships, paymentVerified, attempts, incidents] = await Promise.all([
    db.order.findUniqueOrThrow({ where: { id: orderId } }),
    db.membership.count({ where: { orderId } }),
    db.auditLog.count({ where: { entityId: orderId, action: "payment_verified" } }),
    db.paymentAttempt.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } }),
    db.paymentIncident.findMany({ where: { orderId }, orderBy: { openedAt: "asc" } }),
  ]);
  return {
    status: order.status,
    memberships,
    paymentVerified,
    attempts: attempts.map(({ status, settlementResult }) => ({ status, settlementResult })),
    incidents: incidents.map((incident) => incident.kind),
  };
}

/**
 * يرسل نموذج الزر كما يرسله متصفح بلا JavaScript (حقوله المخفية كلها)، ولا يتبع التحويل. يرجع حالة
 * الرد. يُستعمل لمحاكاة عميل دفع عند المزوّد ولم يعد إلى الموقع.
 */
export async function submitWithoutFollowing(page: Page, buttonName: string): Promise<number> {
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: buttonName }) });
  const inputs = form.locator("input[name]");
  const fields: Record<string, string> = {};
  for (let index = 0; index < (await inputs.count()); index += 1) {
    const input = inputs.nth(index);
    const name = (await input.getAttribute("name")) ?? "";
    fields[name] = (await input.getAttribute("value")) ?? "";
  }
  const response = await page.request.post(page.url(), {
    multipart: fields,
    maxRedirects: 0,
    headers: { origin: new URL(page.url()).origin },
  });
  return response.status();
}

/** يكرر طلب الإرسال نفسه مرتين على الشبكة (ضغطتان حقيقيتان) ويجمع وجهة التحويل لكل منهما. */
export async function sendTwice(page: Page, path: string, destinations: string[]) {
  await page.route(
    (url) => url.pathname === path,
    async (route: Route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      const first = await route.fetch({ maxRedirects: 0 });
      const second = await route.fetch({ maxRedirects: 0 });
      for (const response of [first, second]) {
        const headers = response.headers();
        destinations.push(headers["x-action-redirect"] ?? headers.location ?? "");
      }
      await route.fulfill({ response: second });
    },
  );
}

/** يدفع بنجاح في صفحة مزوّد الاختبار ويعود إلى صفحة الطلب. */
export async function payDemo(page: Page): Promise<void> {
  await page.getByRole("button", { name: "دفع ناجح" }).click();
  await expect(page).toHaveURL(ORDER_URL);
}

/** عميل جديد دخل بجواله: جلسة كالتي ينشئها رمز الجوال الصحيح. الكوكي بلا `Secure` لأن الاختبار على http محلي. */
export async function signedInCustomer(
  context: BrowserContext,
  db: Db,
  clubId: string,
  url: string,
): Promise<{ readonly customerId: string }> {
  const customerId = await ensureVerifiedCustomer(db, clubId, testBuyer(randomMobile()).mobile);
  const { token } = await createCustomerSession(db, clubId, customerId);
  await context.addCookies([
    { name: "masar_customer_session", value: token, url, httpOnly: true, sameSite: "Lax" },
  ]);
  return { customerId };
}
