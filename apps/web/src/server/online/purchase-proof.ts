import "server-only";
import { z } from "zod";
import { protect, reveal } from "./vault";

/** نافذة الدخول بضغطة واحدة بعد الشراء، يفرضها الخادم لا عمر الكوكي وحده. */
const ENTRY_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;
const ENTRY_WINDOW_MS = ENTRY_WINDOW_DAYS * DAY_MS;
const PURPOSE = "online_purchase";
const PUBLIC_TOKEN = /^[A-Za-z0-9_-]{43}$/u;

const proofSchema = z.object({ token: z.string().regex(PUBLIC_TOKEN), issuedAt: z.number() });

export interface PurchaseProof {
  readonly token: string;
  /** هل يصلح لإصدار جلسة الحساب الصحي؟ رمز الطلب العام وحده لا يصلح. */
  readonly canEnter: boolean;
}

/** يختم رمز الطلب لمتصفح المشتري. من يعرف رابط الطلب وحده لا يستطيع صنع هذا الختم (EA-041). */
export function sealPurchase(token: string, now: Date): string {
  return protect({ token, issuedAt: now.getTime() }, PURPOSE);
}

/**
 * يقرأ كوكي الشراء. الرمز الخام (كوكي ما قبل الختم، أو مكتوب باليد من رابط الطلب) يعرض حالة الطلب
 * ودفعه كما تفعل صفحته العامة، ولا يفتح الحساب.
 */
export function openPurchase(cookie: string | undefined, now: Date): PurchaseProof | null {
  if (cookie === undefined || cookie === "") return null;
  if (PUBLIC_TOKEN.test(cookie)) return { token: cookie, canEnter: false };
  try {
    const parsed = proofSchema.safeParse(reveal(cookie, PURPOSE));
    if (!parsed.success) return null;
    const age = now.getTime() - parsed.data.issuedAt;
    return { token: parsed.data.token, canEnter: age >= 0 && age < ENTRY_WINDOW_MS };
  } catch {
    return null;
  }
}
