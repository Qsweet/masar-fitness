export interface TabbyConfig {
  readonly secretKey: string;
  readonly merchantCode: string;
}

export interface TamaraConfig {
  readonly apiToken: string;
  readonly notificationToken: string;
  readonly sandbox: boolean;
}

export interface BnplConfig {
  readonly tabby: TabbyConfig | null;
  readonly tamara: TamaraConfig | null;
}

export interface BnplAvailability {
  readonly tabby: boolean;
  readonly tamara: boolean;
}

function nonEmpty(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed !== undefined && trimmed.length > 0 ? trimmed : null;
}

/** يقرأ إعدادات التقسيط (Tabby / Tamara) من متغيرات البيئة (Fail-Closed عند غياب المفاتيح). */
export function parseBnplConfig(env: Readonly<Record<string, string | undefined>>): BnplConfig {
  const tabbyKey = nonEmpty(env.TABBY_SECRET_KEY);
  const tabbyMerchant = nonEmpty(env.TABBY_MERCHANT_CODE);
  const tamaraToken = nonEmpty(env.TAMARA_API_TOKEN);
  const tamaraNotify = nonEmpty(env.TAMARA_NOTIFICATION_TOKEN);
  return {
    tabby:
      tabbyKey !== null && tabbyMerchant !== null
        ? { secretKey: tabbyKey, merchantCode: tabbyMerchant }
        : null,
    tamara:
      tamaraToken !== null && tamaraNotify !== null
        ? {
            apiToken: tamaraToken,
            notificationToken: tamaraNotify,
            sandbox: env.TAMARA_SANDBOX === "true",
          }
        : null,
  };
}

/** يرجع هل خيارات التقسيط مفعّلة فعليًا بمفاتيحها أم لا (للتحكم الديناميكي بالواجهة). */
export function bnplAvailability(
  env: Readonly<Record<string, string | undefined>>,
): BnplAvailability {
  const parsed = parseBnplConfig(env);
  return { tabby: parsed.tabby !== null, tamara: parsed.tamara !== null };
}
