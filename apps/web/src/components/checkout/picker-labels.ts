import type { Dictionary } from "@/i18n/dictionaries";

type SelectorCopy = Dictionary["paymentSelector"];

/** نصوص قائمة وسائل الدفع المرسلة إلى المتصفح: ما يعرضه المكوّن وحده، بلا أسماء المزوّدين في القاموس. */
export type PickerLabels = Pick<SelectorCopy, "title" | "secureNote">;

export function pickerLabels(selector: SelectorCopy): PickerLabels {
  return { title: selector.title, secureNote: selector.secureNote };
}
