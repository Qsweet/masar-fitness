"use client";

import { saveText } from "./save-text";

/**
 * تنبيه إخفاق الحفظ وزر إعادته (EA-064). التنبيه يُزال أثناء الإعادة ثم يظهر من جديد إن أخفقت، فيقرؤه قارئ
 * الشاشة كل مرة. والزر يبقى ولا يُعطَّل، فلا يضيع التركيز.
 */
export function SaveFailure({
  failed,
  retrying,
  message,
  onRetry,
}: {
  readonly failed: boolean;
  readonly retrying: boolean;
  readonly message: string;
  readonly onRetry: () => void;
}) {
  if (!failed && !retrying) return null;
  return (
    <div className="mo-stack">
      {!retrying && (
        <p className="mo-notice" role="alert">
          {message}
        </p>
      )}
      <button
        type="button"
        className="mo-secondary"
        aria-disabled={retrying}
        onClick={() => {
          if (!retrying) onRetry();
        }}
      >
        {retrying ? saveText.saving : saveText.retry}
      </button>
    </div>
  );
}
