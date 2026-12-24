"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { LoggedSetSummary } from "@/server/online/twin";
import { logWorkoutSetInstantAction } from "@/server/online/twin-actions";

const TENTHS_PER_KG = 10;

export interface LoggerRow extends LoggedSetSummary {
  readonly state: "saved" | "saving" | "failed";
}

function isSameSet(a: LoggedSetSummary, b: LoggedSetSummary): boolean {
  return a.blockIndex === b.blockIndex && a.setNumber === b.setNumber;
}

function withRow(rows: readonly LoggerRow[], next: LoggerRow): readonly LoggerRow[] {
  return rows.some((row) => isSameSet(row, next))
    ? rows.map((row) => (isSameSet(row, next) ? next : row))
    : [...rows, next];
}

/** الرفض وانقطاع الشبكة إخفاق واحد. إعادة التوجيه (جلسة انتهت) يكملها Next. */
async function sendSet(activityKey: string, row: LoggedSetSummary): Promise<boolean> {
  const { blockIndex, setNumber, reps, weightTenths, rpe } = row;
  const weightKg = weightTenths / TENTHS_PER_KG;
  try {
    const input = { activityKey, blockIndex, setNumber, reps, weightKg, rpe };
    return (await logWorkoutSetInstantAction(input)).ok;
  } catch (error) {
    unstable_rethrow(error);
    return false;
  }
}

/** تنبيه المتصفح قبل إغلاق الصفحة أو تحديثها وفيها جولة لم تُحفظ. */
function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [active]);
}

/**
 * حفظ جولات التمرين بلا فقد (EA-064): الجولة تبقى ظاهرة بحالتها حتى يؤكدها الخادم. الإعادة آمنة لأنه يكتب
 * على رقم الجولة نفسه. `onLatestSaved` (مؤقّت الراحة) بعد تأكيد آخر جولة وحدها: بدؤه قبل التأكيد يوحي
 * بحفظ لم يتم، وإعادة جولة قديمة لا تقطع الراحة الحالية.
 */
export function useSetSaver(
  activityKey: string,
  loggedSets: readonly LoggedSetSummary[],
  onLatestSaved: (() => void) | undefined,
) {
  const [rows, setRows] = useState<readonly LoggerRow[]>(() =>
    loggedSets.map((row) => ({ ...row, state: "saved" })),
  );
  const [retrying, setRetrying] = useState(false);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const failed = rows.filter((row) => row.state === "failed");
  useLeaveWarning(failed.length > 0);

  function send(batch: readonly LoggedSetSummary[], latest: LoggedSetSummary | undefined): void {
    if (inFlight.current || latest === undefined) return;
    inFlight.current = true;
    const mark = (row: LoggedSetSummary, state: LoggerRow["state"]) => {
      setRows((prev) => withRow(prev, { ...row, state }));
    };
    for (const row of batch) mark(row, "saving");
    startTransition(async () => {
      try {
        for (const row of batch) {
          const ok = await sendSet(activityKey, row);
          mark(row, ok ? "saved" : "failed");
          if (ok && isSameSet(row, latest)) onLatestSaved?.();
        }
      } finally {
        inFlight.current = false;
        setRetrying(false);
      }
    });
  }

  return {
    rows,
    pending,
    retrying,
    hasFailed: failed.length > 0,
    saveSet: (row: LoggedSetSummary) => {
      send([row], row);
    },
    retry: () => {
      if (inFlight.current) return;
      setRetrying(true);
      send(failed, rows.at(-1));
    },
  };
}
