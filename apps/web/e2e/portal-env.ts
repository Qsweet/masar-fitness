import { tmpdir } from "node:os";
import { join } from "node:path";
import { devices } from "@playwright/test";
import { ADMIN_ENV } from "./admin-env";
import { ONLINE_ENV } from "./online-env";
import { FAKE_PAYMENTS_ENV } from "./payments-env";

/**
 * بيئة خادم بوابة المشترك (يلا ستارت بعد الدخول). لها مضيفها المستقل كما في النشر (القرار 144): النادي على
 * ‎localhost‎ والبوابة على ‎*.localhost‎ الذي يحلّه Chromium إلى الجهاز نفسه. مضيف النادي غير عنوان ربط
 * الخادم (‎127.0.0.1‎) كما في الحاوية: Next يجلب صفحة ما بعد الإرسال من عنوان الربط نفسه. المفاتيح قيم اختبار لا أسرار.
 */
const PORTAL_PORT_OFFSET = 8;
export const PORTAL_HOST = "yalla.localhost";

const KEY_BYTES = 32;
export const PORTAL_DATA_KEY = "ab".repeat(KEY_BYTES);

const MAIL_URL = "https://mail.example.test/send";

/** صندوق بريد وهمي لكل منفذ: يكتب فيه `portal-mail-sink.mjs` ويقرؤه الاختبار. */
export function mailboxFile(port: number): string {
  return join(tmpdir(), `masar-e2e-portal-mail-${String(port)}.jsonl`);
}

/** `NODE_OPTIONS` تحمّل ناقل البريد الوهمي داخل الخادم قبل كوده، فلا تخرج رسالة ولا أي طلب آخر إلى الشبكة. */
export function mailSink(port: number) {
  return {
    ONLINE_DATA_KEYS: "",
    ONLINE_DATA_KEY: PORTAL_DATA_KEY,
    ONLINE_MAIL_URL: MAIL_URL,
    ONLINE_MAIL_TOKEN: "e2e-mail-token-not-a-secret",
    PORTAL_MAILBOX: mailboxFile(port),
    NODE_OPTIONS: `--import ${new URL("./portal-mail-sink.mjs", import.meta.url).href}`,
  };
}

function portalEnv(port: number) {
  return {
    ...ONLINE_ENV,
    ...ADMIN_ENV,
    CHECKOUT_ENABLED: "false",
    PAYMENTS_MODE: "off",
    ONLINE_PREVIEW: "",
    ONLINE_SALES_ENABLED: "",
    ...mailSink(port),
    YALLA_START_DOMAIN: PORTAL_HOST,
  };
}

/**
 * خادم الدفع: الشراء مفتوح ومعه بيع يلا ستارت (`online-purchase.spec.ts`): مزوّد الاختبار نفسه، والبريد في صندوق وهمي،
 * وأي طلب خارج الجهاز مرفوض.
 */
export function onlineSalesEnv(port: number) {
  return {
    ...ONLINE_ENV,
    ...FAKE_PAYMENTS_ENV,
    ONLINE_PREVIEW: "",
    ONLINE_SALES_ENABLED: "yes",
    // بيع الخدمات وحجزها (القرار 181): بلا باقة خدمة لا يتغير شيء على بقية اختبارات هذا الخادم
    SERVICES_ENABLED: "true",
    ...mailSink(port),
  };
}

/** ملفات البوابة ومشروعاها. كل اختبار ينشئ مشتركه، فلا تتداخل مع مشروع آخر. */
export const PORTAL_SPEC = /[\\/]portal-[a-z]+\.spec\.ts$/;
const VIEWPORTS = {
  "portal-390": { width: 390, height: 844 },
  "portal-1440": { width: 1440, height: 900 },
} as const;
export const PORTAL = Object.keys(VIEWPORTS);

export function portalProjects(basePort: number, dependencies: readonly string[]) {
  const baseURL = `http://${PORTAL_HOST}:${String(basePort + PORTAL_PORT_OFFSET)}`;
  return Object.entries(VIEWPORTS).map(([name, viewport]) => ({
    name,
    testMatch: PORTAL_SPEC,
    dependencies: [...dependencies],
    use: { ...devices["Desktop Chrome"], viewport, baseURL },
  }));
}

/** منفذ خادم البوابة وعنوان النادي عليه (`SITE_URL`) وبيئته. */
export function portalServer(basePort: number) {
  const port = basePort + PORTAL_PORT_OFFSET;
  return [port, `http://localhost:${String(port)}`, portalEnv(port)] as const;
}
