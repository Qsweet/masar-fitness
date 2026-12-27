import { describe, expect, it } from "vitest";
import { InvalidEnvError, parseEnv } from "./parse-env";

const SECRET_KEY = "sk_test_fixture-not-a-real-key";
const LIVE_SECRET_KEY = "sk_live_fixture-not-a-real-key";
const WEBHOOK_SECRET = "w".repeat(40);
const base = {
  DATABASE_URL: "postgresql://user:pass@db.internal:5432/masar",
  SITE_URL: "https://preview.example.com",
};
const moyasar = {
  ...base,
  PAYMENTS_MODE: "test",
  PAYMENTS_PROVIDER: "moyasar",
  PAYMENTS_MIN_PAYMENT_MINUTES: "10",
  MOYASAR_SECRET_KEY: SECRET_KEY,
  MOYASAR_WEBHOOK_SECRET: WEBHOOK_SECRET,
};
const fake = {
  ...base,
  SITE_URL: "http://127.0.0.1:3102",
  PAYMENTS_MODE: "test",
  PAYMENTS_PROVIDER: "fake",
  PAYMENTS_MIN_PAYMENT_MINUTES: "10",
  PAYMENTS_FAKE_WEBHOOK_SECRET: WEBHOOK_SECRET,
};
const live = { ...moyasar, PAYMENTS_MODE: "live", MOYASAR_SECRET_KEY: LIVE_SECRET_KEY };
const CHECKOUT_OFF =
  "CHECKOUT_ENABLED: in production, checkout requires live Moyasar payments (PAYMENTS_MODE=live) or an explicit non-indexed sandbox preview";

function failureOf(raw: Record<string, string | undefined>): InvalidEnvError {
  try {
    parseEnv(raw);
  } catch (error) {
    if (error instanceof InvalidEnvError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected parseEnv to throw");
}

function problemsOf(raw: Record<string, string | undefined>): readonly string[] {
  return failureOf(raw).problems;
}

describe("parseEnv: الدفع اختياري ومغلق افتراضيًا", () => {
  it.each([{}, { PAYMENTS_MODE: "" }, { PAYMENTS_MODE: "off" }])(
    "بلا وضع دفع الإعداد كما كان: %j",
    (extra) => {
      expect(parseEnv({ ...base, ...extra }).PAYMENTS).toEqual({ mode: "off" });
    },
  );

  it("Moyasar التجريبي: المفاتيح داخل PAYMENTS وحده، لا حقولًا خامًا في الإعداد", () => {
    const env = parseEnv(moyasar);
    expect(env.PAYMENTS).toEqual({
      mode: "test",
      provider: "moyasar",
      minPaymentMinutes: 10,
      moyasarSecretKey: SECRET_KEY,
      moyasarWebhookSecret: WEBHOOK_SECRET,
      moyasarHostedPageOrigin: null,
    });
    expect(Object.keys(env).sort()).toEqual([
      "ADMIN_SECRET_KEY",
      "APP_VERSION",
      "BACKUP_CONFIGURED",
      "BACKUP_STATUS_DIR",
      "CHECKOUT_ENABLED",
      "CHECKOUT_PREVIEW",
      "COMPLAINTS_ENABLED",
      "DATABASE_URL",
      "INDEXNOW_KEY",
      "MEDIA_DIR",
      "MEDIA_UPLOADS",
      "NODE_ENV",
      "PAYMENTS",
      "PAYMENTS_ALLOW_FAKE",
      "PAYMENTS_PUBLIC_SANDBOX",
      "SERVICES_ENABLED",
      "SITE_INDEXABLE",
      "SITE_URL",
      "SITE_VERIFICATION",
      "TRACKING_TRANSPORT",
      "YALLA_START_DOMAIN",
    ]);
  });

  it("الإقلاع يفشل مع مفتاح حي في وضع التجربة، ومع وضع غير معروف، ومع سر إشعار ناقص", () => {
    expect(problemsOf({ ...moyasar, MOYASAR_SECRET_KEY: "sk_live_fixture" })).toEqual([
      "MOYASAR_SECRET_KEY: must start with sk_test_ in test mode",
    ]);
    expect(problemsOf({ ...moyasar, PAYMENTS_MODE: "LIVE" })).toEqual([
      "PAYMENTS_MODE: must be off, test, or live",
    ]);
    expect(problemsOf({ ...moyasar, MOYASAR_WEBHOOK_SECRET: undefined })).toEqual([
      "MOYASAR_WEBHOOK_SECRET: is required for the selected payment provider",
    ]);
  });

  it("رسالة الخطأ تذكر اسم المتغير لا قيمته", () => {
    const secret = "sk_live_must-never-be-printed-anywhere";
    const failure = failureOf({
      ...moyasar,
      MOYASAR_SECRET_KEY: secret,
      MOYASAR_WEBHOOK_SECRET: "tiny",
    });
    expect(failure.message).toContain("MOYASAR_SECRET_KEY");
    expect(failure.message).toContain("MOYASAR_WEBHOOK_SECRET");
    expect(failure.message).not.toContain(secret);
    expect(failure.message).not.toContain("tiny");
  });

  const FAKE_REJECTED =
    "PAYMENTS_PROVIDER: fake is a local simulation: SITE_URL must be a loopback address, and production builds also need PAYMENTS_ALLOW_FAKE=yes";

  it("مزوّد الاختبار: عنوان الجهاز نفسه دائمًا، وعلى بناء إنتاجي بإذن صريح أيضًا", () => {
    expect(parseEnv(fake).PAYMENTS).toMatchObject({ provider: "fake" });
    expect(problemsOf({ ...fake, SITE_URL: "https://preview.example.com" })).toEqual([
      FAKE_REJECTED,
    ]);
    const production = { ...fake, NODE_ENV: "production", CHECKOUT_ENABLED: "true" };
    expect(problemsOf(production)).toEqual([FAKE_REJECTED]);
    for (const value of ["true", "1", "YES", ""]) {
      expect(problemsOf({ ...production, PAYMENTS_ALLOW_FAKE: value })).toEqual([FAKE_REJECTED]);
    }
    const allowed = parseEnv({ ...production, PAYMENTS_ALLOW_FAKE: "yes" });
    expect(allowed).toMatchObject({ PAYMENTS_ALLOW_FAKE: true, PAYMENTS: { provider: "fake" } });
    // الإذن لا يغني عن عنوان الجهاز
    const publicUrl = {
      ...production,
      PAYMENTS_ALLOW_FAKE: "yes",
      SITE_URL: "https://preview.example.com",
    };
    expect(problemsOf(publicUrl)).toContain(FAKE_REJECTED);
  });
});

describe("parseEnv: فتح الشراء في الإنتاج (القرار 54)", () => {
  const production = { ...moyasar, NODE_ENV: "production", CHECKOUT_ENABLED: "true" };

  const sandbox = { ...production, PAYMENTS_PUBLIC_SANDBOX: "yes" };

  it("الافتراضي آمن: Moyasar التجريبي وحده لا يفتح الشراء على رابط عام", () => {
    expect(problemsOf(production)).toEqual([CHECKOUT_OFF]);
    for (const value of ["true", "1", "YES"]) {
      expect(problemsOf({ ...production, PAYMENTS_PUBLIC_SANDBOX: value })).toEqual([CHECKOUT_OFF]);
    }
  });

  it("بالإذن الصريح مع Moyasar التجريبي وفهرسة مغلقة: مقبول", () => {
    expect(parseEnv(sandbox)).toMatchObject({
      CHECKOUT_ENABLED: true,
      SITE_INDEXABLE: false,
      PAYMENTS_PUBLIC_SANDBOX: true,
    });
  });

  it("الإذن الصريح بلا Moyasar التجريبي لا يكفي", () => {
    const noProvider = { ...base, NODE_ENV: "production", CHECKOUT_ENABLED: "true" };
    expect(problemsOf({ ...noProvider, PAYMENTS_PUBLIC_SANDBOX: "yes" })).toEqual([CHECKOUT_OFF]);
  });

  it("الموقع المفهرس لا يفتح الشراء ولو مع Moyasar التجريبي", () => {
    expect(problemsOf({ ...sandbox, SITE_INDEXABLE: "true" })).toEqual([CHECKOUT_OFF]);
  });

  it("بلا مزوّد دفع يبقى الشراء مغلقًا على الرابط العام كما كان", () => {
    expect(problemsOf({ ...base, NODE_ENV: "production", CHECKOUT_ENABLED: "true" })).toEqual([
      CHECKOUT_OFF,
    ]);
  });

  it("الدفع المضبوط لا يفتح الشراء وحده: العلم يبقى مغلقًا افتراضيًا", () => {
    expect(parseEnv({ ...moyasar, NODE_ENV: "production" }).CHECKOUT_ENABLED).toBe(false);
  });
});

describe("parseEnv: الدفع الحي (مفعَّل منذ v7.0.0، الإيداع d17ab6e)", () => {
  const production = { ...live, NODE_ENV: "production", CHECKOUT_ENABLED: "true" };

  it("Moyasar الحي بمفتاح sk_live_ يفتح الشراء في الإنتاج على رابط https عام، مفهرسًا أو لا", () => {
    expect(parseEnv(production)).toMatchObject({
      CHECKOUT_ENABLED: true,
      PAYMENTS: { mode: "live", provider: "moyasar", moyasarSecretKey: LIVE_SECRET_KEY },
    });
    expect(parseEnv({ ...production, SITE_INDEXABLE: "true" }).SITE_INDEXABLE).toBe(true);
  });

  it("الوضع الحي بمفتاح تجريبي يفشل عند الإقلاع، والرسالة بلا قيمة المفتاح", () => {
    const failure = failureOf({ ...production, MOYASAR_SECRET_KEY: SECRET_KEY });
    expect(failure.problems).toEqual(["MOYASAR_SECRET_KEY: must start with sk_live_ in live mode"]);
    expect(failure.message).not.toContain(SECRET_KEY);
  });

  it("الوضع الحي يرفض مزوّد الاختبار ولو على عنوان الجهاز نفسه بإذن صريح", () => {
    const fakeLive = { ...fake, PAYMENTS_MODE: "live", PAYMENTS_ALLOW_FAKE: "yes" };
    expect(problemsOf(fakeLive)).toEqual([
      "PAYMENTS_PROVIDER: fake provider is forbidden in live mode",
    ]);
  });

  it("الوضع الحي لا يجتمع مع إذن المعاينة التجريبية ولا مع معاينة الشراء بلا دفع", () => {
    expect(problemsOf({ ...production, PAYMENTS_PUBLIC_SANDBOX: "yes" })).toEqual([CHECKOUT_OFF]);
    expect(problemsOf({ ...production, CHECKOUT_PREVIEW: "yes" })).toEqual([
      CHECKOUT_OFF,
      "CHECKOUT_PREVIEW: needs SITE_INDEXABLE off and PAYMENTS_MODE off: preview orders are never paid",
    ]);
  });

  it("الوضع الحي في الإنتاج يلزمه https", () => {
    expect(problemsOf({ ...production, SITE_URL: "http://preview.example.com" })).toEqual([
      "SITE_URL: must use https in production",
    ]);
  });

  it("المفتاح الحي لا يفتح الشراء وحده: العلم يبقى مغلقًا افتراضيًا", () => {
    expect(parseEnv({ ...live, NODE_ENV: "production" }).CHECKOUT_ENABLED).toBe(false);
  });
});
