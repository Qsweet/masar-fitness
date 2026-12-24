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

/**
 * نموذج بوابة المشترك: إن لم يصل الإرسال (شبكة أو عطل خادم) بقي ما كتبه في مكانه مع تنبيه، بدل صفحة العطل
 * التي تمحوه (EA-064). `action` باقٍ على النموذج، فيعمل قبل تحميل JavaScript أيضًا.
 */
export function MemberForm({
  action,
  className,
  guard,
  onBeforeSubmit,
  children,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly className?: string | undefined;
  /** false يوقف الإرسال، وعلى صاحبه أن يقول السبب. */
  readonly guard?: () => boolean;
  readonly onBeforeSubmit?: () => void;
  readonly children: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending || guard?.() === false) return;
    const data = submittedData(event);
    onBeforeSubmit?.();
    setFailed(false);
    startTransition(async () => {
      try {
        await action(data);
      } catch (error) {
        unstable_rethrow(error);
        setFailed(true);
      }
    });
  }

  return (
    <>
      <form action={action} className={className} onSubmit={handleSubmit} aria-busy={pending}>
        {children}
      </form>
      {failed && (
        <p className="mo-notice" role="alert">
          {saveText.unavailable}
        </p>
      )}
    </>
  );
}
