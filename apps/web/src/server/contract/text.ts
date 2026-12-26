import "server-only";
import { readLegalText, type LegalText } from "@masar/domain";

/** نص عقد من صيغته المحفوظة. صيغة لا تُقرأ عطل لا حالة عمل: القاعدة لا تقبل نصًا ببصمة غيره. */
export function contractText(document: { readonly content: string }): LegalText {
  const text = readLegalText(document.content);
  if (text === null) {
    throw new Error("contract text is unreadable");
  }
  return text;
}
