/**
 * إعداد الدفع من متغيرات البيئة. كلها اختيارية: بلا `PAYMENTS_MODE` (أو `off`) لا مزوّد ولا زر دفع
 * والسلوك كما كان. الأخطاء تذكر اسم المتغير وسبب الرفض فقط، لا قيمته.
 * الأسماء في PHASE4_PAYMENTS_DESIGN §5.12، ومعها `PAYMENTS_PROVIDER` لاختيار المحوّل (القرار 53).
 */
import { err, ok, type Result } from "@masar/domain";

export const PAYMENT_ENV_VARIABLES = [
  "PAYMENTS_MODE",
  "PAYMENTS_PROVIDER",
  "PAYMENTS_MIN_PAYMENT_MINUTES",
  "MOYASAR_SECRET_KEY",
  "MOYASAR_WEBHOOK_SECRET",
  "MOYASAR_HOSTED_PAGE_ORIGIN",
  "PAYMENTS_FAKE_WEBHOOK_SECRET",
] as const;

export type PaymentEnvVariable = (typeof PAYMENT_ENV_VARIABLES)[number];
export type PaymentEnv = Readonly<Partial<Record<PaymentEnvVariable, string | undefined>>>;

export interface ConfigProblem {
  readonly variable: PaymentEnvVariable;
  readonly message: string;
}

interface ActiveBase {
  readonly mode: "test" | "live";
  /** أقل وقت معقول لإكمال الدفع بالدقائق. بلا قيمة افتراضية: يُقاس في التجربة (WP0). */
  readonly minPaymentMinutes: number;
}

export type PaymentsConfig =
  | { readonly mode: "off" }
  | (ActiveBase & {
      readonly provider: "moyasar";
      readonly moyasarSecretKey: string;
      readonly moyasarWebhookSecret: string;
      /**
       * أصل صفحة الدفع المستضافة (`https://host`) لسياسة CSP `form-action`، أو null. بلا قيمة افتراضية:
       * نطاق الصفحة غير موثق ويُقرأ من رابط فاتورة حقيقية في التجربة (WP0).
       */
      readonly moyasarHostedPageOrigin: string | null;
    })
  /** مزوّد اختبار في الذاكرة: للاختبارات والعرض التجريبي المحلي فقط، لا مال حقيقي. */
  | (ActiveBase & { readonly provider: "fake"; readonly fakeWebhookSecret: string });

export type ActivePaymentsConfig = Exclude<PaymentsConfig, { mode: "off" }>;

/** بادئات المفاتيح السرية في Moyasar: docs.moyasar.com/docs/getting-started/authentication.md */
const MOYASAR_TEST_SECRET_PREFIX = "sk_test_";
const MOYASAR_LIVE_SECRET_PREFIX = "sk_live_";
/** أقل طول لسر الإشعار. `openssl rand -hex 32` يعطي 64 محرفًا. */
const MIN_WEBHOOK_SECRET_LENGTH = 32;
const MAX_MIN_PAYMENT_MINUTES = 120;
const POSITIVE_INTEGER = /^[1-9][0-9]*$/;

function present(value: string | undefined): value is string {
  return value !== undefined && value !== "";
}

function webhookSecretProblem(variable: PaymentEnvVariable, value: string | undefined) {
  if (!present(value)) {
    return { variable, message: "is required for the selected payment provider" };
  }
  if (value.length < MIN_WEBHOOK_SECRET_LENGTH) {
    const length = String(MIN_WEBHOOK_SECRET_LENGTH);
    return { variable, message: `must be at least ${length} characters` };
  }
  return undefined;
}

/** `PAYMENTS_MIN_PAYMENT_MINUTES` وحدها، أو null إن غابت أو رُفضت (بدء التقسيط يحتاجها بلا Moyasar). */
export function readMinPaymentMinutes(
  env: Readonly<Record<string, string | undefined>>,
): number | null {
  const problems: ConfigProblem[] = [];
  const raw = env.PAYMENTS_MIN_PAYMENT_MINUTES;
  const minutes = minPaymentMinutes({ PAYMENTS_MIN_PAYMENT_MINUTES: raw }, problems);
  return problems.length === 0 ? minutes : null;
}

function minPaymentMinutes(env: PaymentEnv, problems: ConfigProblem[]): number {
  const variable = "PAYMENTS_MIN_PAYMENT_MINUTES";
  const raw = env[variable];
  if (!present(raw)) {
    problems.push({ variable, message: "is required when payments are on (no default)" });
    return 0;
  }
  const minutes = POSITIVE_INTEGER.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(minutes) || minutes > MAX_MIN_PAYMENT_MINUTES) {
    const max = String(MAX_MIN_PAYMENT_MINUTES);
    problems.push({ variable, message: `must be a whole number of minutes from 1 to ${max}` });
    return 0;
  }
  return minutes;
}

/** أصل https بلا مسار ولا استعلام، كما يُكتب في سياسة CSP. */
export function isHttpsOrigin(value: string): boolean {
  return URL.canParse(value) && new URL(value).origin === value && value.startsWith("https://");
}

function hostedPageOrigin(env: PaymentEnv, problems: ConfigProblem[]): string | null {
  const origin = env.MOYASAR_HOSTED_PAGE_ORIGIN;
  if (!present(origin)) {
    return null;
  }
  if (!isHttpsOrigin(origin)) {
    const message = "must be an https origin without a path, like https://host.example";
    problems.push({ variable: "MOYASAR_HOSTED_PAGE_ORIGIN", message });
    return null;
  }
  return origin;
}

function moyasarConfig(env: PaymentEnv, base: ActiveBase, problems: ConfigProblem[]) {
  const secretKey = env.MOYASAR_SECRET_KEY;
  const webhookSecret = env.MOYASAR_WEBHOOK_SECRET;
  const expectedPrefix =
    base.mode === "live" ? MOYASAR_LIVE_SECRET_PREFIX : MOYASAR_TEST_SECRET_PREFIX;
  if (!present(secretKey)) {
    problems.push({ variable: "MOYASAR_SECRET_KEY", message: "is required for moyasar" });
  } else if (!secretKey.startsWith(expectedPrefix)) {
    const message = `must start with ${expectedPrefix} in ${base.mode} mode`;
    problems.push({ variable: "MOYASAR_SECRET_KEY", message });
  }
  const secretProblem = webhookSecretProblem("MOYASAR_WEBHOOK_SECRET", webhookSecret);
  if (secretProblem !== undefined) {
    problems.push(secretProblem);
  } else if (webhookSecret === secretKey) {
    const message = "must not equal the API secret key";
    problems.push({ variable: "MOYASAR_WEBHOOK_SECRET", message });
  }
  return {
    ...base,
    provider: "moyasar" as const,
    moyasarSecretKey: secretKey ?? "",
    moyasarWebhookSecret: webhookSecret ?? "",
    moyasarHostedPageOrigin: hostedPageOrigin(env, problems),
  };
}

function fakeConfig(env: PaymentEnv, base: ActiveBase, problems: ConfigProblem[]) {
  const secret = env.PAYMENTS_FAKE_WEBHOOK_SECRET;
  const problem = webhookSecretProblem("PAYMENTS_FAKE_WEBHOOK_SECRET", secret);
  if (problem !== undefined) {
    problems.push(problem);
  }
  return { ...base, provider: "fake" as const, fakeWebhookSecret: secret ?? "" };
}

function activeConfig(
  env: PaymentEnv,
  mode: "test" | "live",
  problems: ConfigProblem[],
): PaymentsConfig {
  const base: ActiveBase = { mode, minPaymentMinutes: minPaymentMinutes(env, problems) };
  if (env.PAYMENTS_PROVIDER === "moyasar") {
    return moyasarConfig(env, base, problems);
  }
  if (env.PAYMENTS_PROVIDER === "fake") {
    if (mode === "live") {
      problems.push({
        variable: "PAYMENTS_PROVIDER",
        message: "fake provider is forbidden in live mode",
      });
      return { mode: "off" };
    }
    return fakeConfig(env, base, problems);
  }
  const message =
    mode === "live"
      ? "must be moyasar in live mode"
      : "must be moyasar or fake when payments are on";
  problems.push({ variable: "PAYMENTS_PROVIDER", message });
  return { mode: "off" };
}

/**
 * يتحقق من إعداد الدفع (`off` أو `test` أو `live`).
 * مفتاح تجريبي في الوضع الحي أو مفتاح حي في وضع التجربة مرفوضان تلقائياً بالبادئة.
 */
export function parsePaymentsConfig(env: PaymentEnv): Result<PaymentsConfig, ConfigProblem[]> {
  const mode = env.PAYMENTS_MODE;
  if (!present(mode) || mode === "off") {
    return ok({ mode: "off" });
  }
  if (mode !== "test" && mode !== "live") {
    return err([{ variable: "PAYMENTS_MODE", message: "must be off, test, or live" }]);
  }
  const problems: ConfigProblem[] = [];
  const config = activeConfig(env, mode, problems);
  return problems.length === 0 ? ok(config) : err(problems);
}
