/** عنوانا واجهة Tabby الإقليميان الموثقان، ولا يُقبل غيرهما (المفتاح السري لا يُرسل لعنوان آخر). */
export const TABBY_API_BASES = ["https://api.tabby.ai", "https://api.tabby.sa"] as const;
export type TabbyApiBase = (typeof TABBY_API_BASES)[number];
/** الافتراضي هو العنوان المستعمل قبل `TABBY_API_BASE`، إلى أن يؤكد المالك منطقة الحساب. */
export const DEFAULT_TABBY_API_BASE: TabbyApiBase = "https://api.tabby.ai";

export interface TabbyConfig {
  readonly secretKey: string;
  readonly merchantCode: string;
  readonly apiBase: TabbyApiBase;
}

export interface TamaraConfig {
  readonly apiToken: string;
  readonly notificationToken: string;
  readonly sandbox: boolean;
}

/** خلل ضبط: اسم المتغير ورسالة ثابتة، بلا قيمته. */
export interface BnplConfigProblem {
  readonly variable: "TABBY_API_BASE";
  readonly message: string;
}

export interface BnplConfig {
  readonly tabby: TabbyConfig | null;
  readonly tamara: TamaraConfig | null;
  readonly problems: readonly BnplConfigProblem[];
}

export interface BnplAvailability {
  readonly tabby: boolean;
  readonly tamara: boolean;
}

function nonEmpty(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed !== undefined && trimmed.length > 0 ? trimmed : null;
}

/** عنوان Tabby: الافتراضي بلا قيمة، وإحدى القيمتين المسموحتين حرفيًّا، وإلا null (خلل ضبط). */
function tabbyApiBase(raw: string | undefined): TabbyApiBase | null {
  const value = nonEmpty(raw);
  if (value === null) return DEFAULT_TABBY_API_BASE;
  return TABBY_API_BASES.find((base) => base === value) ?? null;
}

function tabbyConfig(
  env: Readonly<Record<string, string | undefined>>,
  problems: BnplConfigProblem[],
): TabbyConfig | null {
  const secretKey = nonEmpty(env.TABBY_SECRET_KEY);
  const merchantCode = nonEmpty(env.TABBY_MERCHANT_CODE);
  if (secretKey === null || merchantCode === null) return null;
  const apiBase = tabbyApiBase(env.TABBY_API_BASE);
  if (apiBase === null) {
    // Fail-Closed: قيمة غير مسموحة تعطّل Tabby بدل نداء عنوان مجهول بالمفتاح السري
    problems.push({
      variable: "TABBY_API_BASE",
      message: `must be exactly one of: ${TABBY_API_BASES.join(", ")}`,
    });
    return null;
  }
  return { secretKey, merchantCode, apiBase };
}

/** يقرأ إعدادات التقسيط (Tabby / Tamara) من متغيرات البيئة (Fail-Closed عند غياب المفاتيح). */
export function parseBnplConfig(env: Readonly<Record<string, string | undefined>>): BnplConfig {
  const problems: BnplConfigProblem[] = [];
  const tamaraToken = nonEmpty(env.TAMARA_API_TOKEN);
  const tamaraNotify = nonEmpty(env.TAMARA_NOTIFICATION_TOKEN);
  return {
    tabby: tabbyConfig(env, problems),
    tamara:
      tamaraToken !== null && tamaraNotify !== null
        ? {
            apiToken: tamaraToken,
            notificationToken: tamaraNotify,
            sandbox: env.TAMARA_SANDBOX === "true",
          }
        : null,
    problems,
  };
}

/** يرجع هل خيارات التقسيط مفعّلة فعليًا بمفاتيحها أم لا (للتحكم الديناميكي بالواجهة). */
export function bnplAvailability(
  env: Readonly<Record<string, string | undefined>>,
): BnplAvailability {
  const parsed = parseBnplConfig(env);
  return { tabby: parsed.tabby !== null, tamara: parsed.tamara !== null };
}
