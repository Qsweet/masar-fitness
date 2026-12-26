import type { CheckoutFormState } from "@/server/checkout/form-state";

/**
 * ما كتبه المشتري في بياناته، في ذاكرة الصفحة وحدها (لا تخزين في الجهاز): تطبيق كوبون أو إضافة يعيد رسم
 * النموذج بسعره الجديد، فتعود إليه القيم. يُكتب من حدث الكتابة في المتصفح، فلا قيمة له على الخادم أبدًا.
 */
const DRAFT_FIELDS = ["name", "mobile", "email"] as const;
type DraftField = (typeof DRAFT_FIELDS)[number];

const draft = new Map<DraftField, string>();

function isDraftField(name: string): name is DraftField {
  return (DRAFT_FIELDS as readonly string[]).includes(name);
}

export function rememberBuyerField(name: string, value: string): void {
  if (isDraftField(name)) {
    draft.set(name, value);
  }
}

export function withBuyerDraft(state: CheckoutFormState): CheckoutFormState {
  return draft.size === 0
    ? state
    : { ...state, values: { ...state.values, ...Object.fromEntries(draft) } };
}
