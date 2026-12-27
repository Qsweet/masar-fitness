import { DomainError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { parseBuyerName, type BuyerName } from "./buyer";
import type { OrderStatus } from "./order-state";

/**
 * توقيع العقد قبل الدفع (القرار 183): الاسم الكامل مكتوبًا مع موافقة صريحة على النص المنشور بعينه. لكل علامة
 * عقدها، وغير المنشور لا يُطلب.
 */
export const CONTRACT_BRANDS = ["club", "yalla"] as const;
export type ContractBrand = (typeof CONTRACT_BRANDS)[number];

export function isContractBrand(value: string): value is ContractBrand {
  return (CONTRACT_BRANDS as readonly string[]).includes(value);
}

/** العقد المنشور الآن: نصه بحرفه (`legalTextContent`) وبصمته. */
export interface ContractDocument {
  readonly brand: ContractBrand;
  readonly version: string;
  readonly content: string;
}

/** ما يُحفظ مع الطلب. الوقت وقت إنشاء الطلب بساعة الخادم. */
export interface SignedContract extends ContractDocument {
  readonly signerName: BuyerName;
}

/** ما وصل من النموذج. النسخة للمقارنة وحدها. */
export interface ContractSubmission {
  readonly signature: string | undefined;
  readonly consented: boolean;
  readonly version: string | undefined;
}

/** الاسم الأول واسم العائلة على الأقل، ولكل منهما حرف. */
const MIN_NAME_PARTS = 2;
const LETTER = /\p{L}/u;

function signatureError(reason: string): DomainError {
  return new DomainError("validation", reason, { field: "signature" });
}

function contractError(reason: string): DomainError {
  return new DomainError("validation", reason, { field: "contract" });
}

function parseSignature(input: string): Result<BuyerName, DomainError> {
  const name = parseBuyerName(input);
  if (!name.ok) {
    const short = name.error.reason === "buyer.name_too_short";
    return err(
      signatureError(short ? "contract.signature_required" : "contract.signature_invalid"),
    );
  }
  const parts = name.value.split(" ").filter((part) => LETTER.test(part));
  return parts.length < MIN_NAME_PARTS
    ? err(signatureError("contract.signature_required"))
    : ok(name.value);
}

/**
 * الخادم هو الحكم: `document` المنشور الآن، أو null فلا توقيع يُطلب ولا يُحفظ. ما عُرض على المشتري غير المنشور
 * الآن (نص آخر، أو نُشر العقد أو أُخفي بعد فتح الصفحة) فتوقيعه على شيء آخر ويُطلب من جديد.
 */
export function signContract(
  document: ContractDocument | null,
  submitted: ContractSubmission,
): Result<SignedContract | null, readonly DomainError[]> {
  if (submitted.version !== document?.version) {
    return err([contractError("contract.text_changed")]);
  }
  if (document === null) {
    return ok(null);
  }
  const signature = parseSignature(submitted.signature ?? "");
  const consent = submitted.consented ? [] : [contractError("contract.consent_required")];
  if (signature.ok && submitted.consented) {
    return ok({ ...document, signerName: signature.value });
  }
  return err([...(signature.ok ? [] : [signature.error]), ...consent]);
}

/**
 * هل التوقيع المكتوب هو المحفوظ مع الطلب؟ إعادة إرسال باسم آخر تصحيح للتوقيع لا إعادة للطلب، فلا يُهمل بصمت.
 * `typed` undefined: نموذج بلا حقل توقيع، فلا شيء صُحّح.
 */
export function isStoredSignature(stored: string | null, typed: string | undefined): boolean {
  if (typed === undefined) {
    return true;
  }
  const name = parseBuyerName(typed);
  return name.ok && name.value === stored;
}

/** حالات لا مال فيها ولا يُدفع بعدها إلا بطلب جديد. */
const REPLACEABLE: ReadonlySet<OrderStatus> = new Set(["pending_payment", "expired", "cancelled"]);

/**
 * نموذج طلبه قائم عاد بتوقيع آخر، ولم يختلف غيره: هل يُسمح بطلب جديد بالتوقيع الجديد؟ لا لطلب مدفوع (ومنه المستردّ)
 * ولا لطلب له محاولة دفع حيّة، فلا تُدفع القيمة مرتين. المستدعي يقرأ الحقيقتين تحت قفل الطلب الذي يأخذه بدء الدفع.
 */
export function canReplaceForSignature(status: OrderStatus, hasLiveAttempt: boolean): boolean {
  return !hasLiveAttempt && REPLACEABLE.has(status);
}
