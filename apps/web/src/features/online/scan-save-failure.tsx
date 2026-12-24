"use client";

import { SaveFailure } from "./save-failure";
import { saveText } from "./save-text";
import type { LatestSave } from "./use-latest-save";

/** التقرير محسوب على الجهاز ويُعرض دائمًا؛ هذا ينبه حين لم يصل إلى الحساب (EA-064). */
export function ScanSaveFailure({ save }: { readonly save: LatestSave }) {
  return (
    <SaveFailure
      failed={save.failed}
      retrying={save.retrying}
      message={saveText.scanFailed}
      onRetry={save.retry}
    />
  );
}
