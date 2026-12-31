import { createHash } from "node:crypto";

/**
 * نية الشراء كما تُحفظ في الكوكي بعد إنشاء الطلب: مفتاح منع التكرار وبصمة ما طُلب (الباقة والإضافات
 * والكوبون والإجمالي واللغة). المفتاح وحده لا يكشف طلبًا: إعادته لا تنجح إلا بالبيانات نفسها (بصمة الطلب).
 */
export interface IntentScope {
  readonly slug: string;
  readonly addonSlugs: readonly string[];
  /** الكوبون منظَّفًا كما سُعِّر، أو "" بلا كوبون. */
  readonly coupon: string;
  readonly totalMinor: number;
  readonly locale: string;
  /** نسخة العقد المطلوب توقيعه، أو null. عقد آخر نية جديدة: الطلب القائم موقّع على غيره أو بلا توقيع (القرار 183). */
  readonly contractVersion: string | null;
  /** خطة التقسيط المختارة (`planScope`، القرار 220)، أو null للدفع كاملًا: جدول آخر أو شروط أخرى طلب آخر. */
  readonly payPlan: string | null;
}

export interface StoredIntent {
  readonly idempotencyKey: string;
  readonly signature: string;
}

const FORMAT_PREFIX = "v1.";
const SIGNATURE_LENGTH = 32;
const STORED_PATTERN = new RegExp(
  `^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\.([0-9a-f]{${String(SIGNATURE_LENGTH)}})$`,
);

/** الخطة كما وافق عليها المشتري: تكرارها وجدولها ونسخة شروطها. */
export function planScope(frequency: string, offerKey: string, termsVersion: string): string {
  return [frequency, offerKey, termsVersion].join(":");
}

/** بصمة ثابتة لما يُطلب: تغيّر أي جزء (كوبون، إضافة، سعر) نية جديدة بمفتاح جديد. */
export function intentSignature(scope: IntentScope): string {
  const parts = [
    scope.slug,
    [...scope.addonSlugs].sort().join(","),
    scope.coupon,
    String(scope.totalMinor),
    scope.locale,
    // بلا عقد تبقى البصمة كما كانت، فكوكي صفحة سابقة يعمل
    ...(scope.contractVersion === null ? [] : [scope.contractVersion]),
    ...(scope.payPlan === null ? [] : [`pay:${scope.payPlan}`]),
  ];
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, SIGNATURE_LENGTH);
}

export function encodeIntent(idempotencyKey: string, scope: IntentScope): string {
  return `${FORMAT_PREFIX}${idempotencyKey}.${intentSignature(scope)}`;
}

/** كوكي غائب أو تالف أو بصيغة غير معروفة ⇒ null، بلا خطأ. */
export function decodeIntent(raw: string | undefined): StoredIntent | null {
  if (raw?.startsWith(FORMAT_PREFIX) !== true) {
    return null;
  }
  const match = STORED_PATTERN.exec(raw.slice(FORMAT_PREFIX.length));
  const [, idempotencyKey, signature] = match ?? [];
  return idempotencyKey === undefined || signature === undefined
    ? null
    : { idempotencyKey, signature };
}
