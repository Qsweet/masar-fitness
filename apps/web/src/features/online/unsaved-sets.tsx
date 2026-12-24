"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MemberForm } from "./member-form";
import { saveText } from "./save-text";
import { REPLY_TIMEOUT_MS } from "./workout-limits";

interface UnsavedSets {
  readonly count: number;
  readonly report: (count: number) => void;
}

const UnsavedSetsContext = createContext<UnsavedSets>({ count: 0, report: () => undefined });

/** يصل مسجّل الجولات بزر إنهاء التمرين، وهما في بطاقتين منفصلتين: لا يُنهى تمرين وفيه جولة لم تُحفظ بصمت. */
export function UnsavedSetsProvider({ children }: { readonly children: ReactNode }) {
  const [count, setCount] = useState(0);
  const value = useMemo(() => ({ count, report: setCount }), [count]);
  return (
    <UnsavedSetsContext value={value}>
      <div className="mo-stack">{children}</div>
    </UnsavedSetsContext>
  );
}

/** يبلّغ عن الجولات التي أخفق حفظها أو لم يكتمل. */
export function useReportUnsaved(count: number): void {
  const { report } = useContext(UnsavedSetsContext);
  useEffect(() => {
    report(count);
    return () => {
      report(0);
    };
  }, [count, report]);
}

/**
 * إنهاء التمرين. شاشة ما بعده تقول «تم الحفظ»، فلا يصل إليها ومعه جولة لم تُحفظ إلا باختيار صريح.
 */
export function FinishWorkoutForm({
  action,
  activityKey,
  label,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly activityKey: string;
  readonly label: string;
}) {
  const { count } = useContext(UnsavedSetsContext);
  const [attempts, setAttempts] = useState(0);
  const discard = useRef(false);

  function mayFinish(): boolean {
    const allowed = count === 0 || discard.current;
    discard.current = false;
    if (!allowed) setAttempts((n) => n + 1);
    return allowed;
  }

  return (
    <MemberForm
      action={action}
      className="mo-actions"
      guard={mayFinish}
      retryAfterMs={REPLY_TIMEOUT_MS}
    >
      <input type="hidden" name="key" value={activityKey} />
      <input type="hidden" name="mode" value="finish" />
      <button className="mo-primary">{label}</button>
      {attempts > 0 && count > 0 && (
        <>
          <p key={attempts} className="mo-notice" role="alert">
            {saveText.finishBlocked}
          </p>
          <button
            className="mo-secondary"
            onClick={() => {
              discard.current = true;
            }}
          >
            {saveText.finishAnyway}
          </button>
        </>
      )}
    </MemberForm>
  );
}
