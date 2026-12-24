/** مزوّدو دورة المطابقة: Moyasar إن فُعّل، وتابي وتمارا إن ضُبطت مفاتيحهما. بلا أي قيمة سرية في الناتج. */
import {
  createProvider,
  createTabbyProvider,
  createTamaraProvider,
  parseBnplConfig,
  parsePaymentsConfig,
  type PaymentProvider,
} from "../src/index";

export interface ReconcileProviders {
  readonly providers: readonly PaymentProvider[];
  readonly problems: readonly string[];
}

type Env = Readonly<Record<string, string | undefined>>;

function mainProvider(env: Env, clock: () => Date): ReconcileProviders {
  const parsed = parsePaymentsConfig(env);
  if (!parsed.ok) {
    const problems = parsed.error.map(({ variable, message }) => `${variable}: ${message}`);
    return { providers: [], problems };
  }
  const config = parsed.value;
  if (config.mode === "off") {
    return { providers: [], problems: [] };
  }
  if (config.provider === "fake") {
    // حالة مزوّد الاختبار في ذاكرة عملية الموقع: قراءتها من هنا تُظهر كل جلسة مفقودة
    const message =
      "The fake provider lives inside the web process and cannot be reconciled from a script.";
    return { providers: [], problems: [message] };
  }
  return { providers: [createProvider(config, { fetch, clock })], problems: [] };
}

/** خلل مزوّد لا يحجب مطابقة غيره: تُرجَع المشاكل مع ما صلح، والمستدعي ينهي بخطأ بعد الدورة. */
export function reconcileProviders(env: Env, clock: () => Date): ReconcileProviders {
  const main = mainProvider(env, clock);
  const bnpl = parseBnplConfig(env);
  const providers = [...main.providers];
  if (bnpl.tabby !== null) {
    providers.push(createTabbyProvider(bnpl.tabby, { fetch }));
  }
  if (bnpl.tamara !== null) {
    providers.push(createTamaraProvider(bnpl.tamara, { fetch }));
  }
  const bnplProblems = bnpl.problems.map(({ variable, message }) => `${variable}: ${message}`);
  return { providers, problems: [...main.problems, ...bnplProblems] };
}
