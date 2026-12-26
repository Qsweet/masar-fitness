import "server-only";
import { refresh } from "next/cache";

/**
 * نص العقد يرسمه الخادم في الصفحة ولا يمر في حالة النموذج. حين يتغير بين العرض والإرسال تُرسم الصفحة من جديد مع
 * الرد نفسه، فيصل النص الجديد ونسخته معًا ويبقى ما كتبه المشتري. بلا JavaScript الصفحة كلها تُرسم من جديد أصلًا.
 */
export function refreshContractText(contractError: string | undefined): void {
  if (contractError === "contract.text_changed") {
    refresh();
  }
}
