import { useEffect, useRef, type SyntheticEvent, type RefObject } from "react";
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

function rememberBuyerField(name: string, value: string): void {
  if (isDraftField(name)) {
    draft.set(name, value);
  }
}

/** ما كُتب أو ملأه المتصفح قبل أن تعمل الصفحة، فلم يصل حدث كتابته. */
function rememberBuyerForm(form: HTMLFormElement): void {
  for (const field of DRAFT_FIELDS) {
    const input = form.elements.namedItem(field);
    if (input instanceof HTMLInputElement && input.value !== "") {
      draft.set(field, input.value);
    }
  }
}

export function withBuyerDraft(state: CheckoutFormState): CheckoutFormState {
  return draft.size === 0
    ? state
    : { ...state, values: { ...state.values, ...Object.fromEntries(draft) } };
}

interface BuyerDraftProps {
  readonly ref: RefObject<HTMLFormElement | null>;
  readonly onInput: (event: SyntheticEvent<HTMLFormElement>) => void;
}

/** خصائص النموذج الذي تُحفظ كتابته. */
export function useBuyerDraft(): BuyerDraftProps {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (ref.current !== null) {
      rememberBuyerForm(ref.current);
    }
  }, []);
  return {
    ref,
    onInput: ({ target }) => {
      if (target instanceof HTMLInputElement) {
        rememberBuyerField(target.name, target.value);
      }
    },
  };
}
