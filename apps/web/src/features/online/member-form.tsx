"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type SubmitEvent, type ReactNode } from "react";
import { saveText } from "./save-text";

/** القيم ومعها اسم الزر المضغوط وقيمته، كما يرسلها المتصفح. */
function submittedData(event: SubmitEvent<HTMLFormElement>): FormData {
  const data = new FormData(event.currentTarget);
  const { submitter } = event.nativeEvent;
  if (submitter instanceof HTMLButtonElement && submitter.name !== "") {
    data.append(submitter.name, submitter.value);
  }
  return data;
}

function FormStatus({
  isSaving,
  hasFailed,
}: {
  readonly isSaving: boolean;
  readonly hasFailed: boolean;
}) {
  return (
    <>
      {isSaving && (
        <p className="mo-meta" role="status">
          {saveText.saving}
        </p>
      )}
      {hasFailed && (
        <p className="mo-notice" role="alert">
          {saveText.unavailable}
        </p>
      )}
    </>
  );
}

/**
 * نموذج بوابة المشترك: إن لم يصل الإرسال (شبكة أو عطل خادم) بقي ما كتبه في مكانه مع تنبيه، بدل صفحة العطل
 * التي تمحوه (EA-064). `action` باقٍ على النموذج، فيعمل قبل تحميل JavaScript أيضًا.
 */
export function MemberForm({
  action,
  className,
  guard,
  retryAfterMs,
  onBeforeSubmit,
  children,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly className?: string | undefined;
  /** false يوقف الإرسال، وعلى صاحبه أن يقول السبب. */
  readonly guard?: () => boolean;
  /**
   * لإجراء إعادته آمنة فقط: إن تأخر الرد عنها قيل إنه لم يكتمل وقُبلت إعادة الإرسال. بلاها ينتظر النموذج رده،
   * فلا يُرسل قياس أو سؤال مرتين.
   */
  readonly retryAfterMs?: number;
  readonly onBeforeSubmit?: () => void;
  readonly children: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const [isLate, setIsLate] = useState(false);
  const [pending, startTransition] = useTransition();
  const isWaiting = pending && !isLate;

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    // الحارس أولًا: يستهلك اختيار «أنهِ بدونها» ولو تجاهلنا الضغطة
    if (guard?.() === false || isWaiting) return;
    const data = submittedData(event);
    onBeforeSubmit?.();
    setFailed(false);
    setIsLate(false);
    const timer =
      retryAfterMs === undefined
        ? undefined
        : setTimeout(() => {
            setIsLate(true);
          }, retryAfterMs);
    startTransition(async () => {
      try {
        await action(data);
      } catch (error) {
        unstable_rethrow(error);
        setFailed(true);
      } finally {
        clearTimeout(timer);
      }
    });
  }

  return (
    <>
      <form action={action} className={className} onSubmit={handleSubmit} aria-busy={isWaiting}>
        {children}
      </form>
      <FormStatus
        isSaving={isWaiting && retryAfterMs !== undefined}
        hasFailed={(failed || isLate) && !isWaiting}
      />
    </>
  );
}
