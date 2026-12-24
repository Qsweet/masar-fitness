"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { LoggedSetSummary } from "@/server/online/twin";
import { logWorkoutSetInstantAction } from "@/server/online/twin-actions";
import { useReportUnsaved } from "./unsaved-sets";

const TENTHS_PER_KG = 10;
/** طلب معلّق بلا رد لا يخفق وحده: بعدها تُعدّ الجولة غير محفوظة ويُعرض تنبيهها. */
const SAVE_TIMEOUT_MS = 15_000;

export interface LoggerRow extends LoggedSetSummary {
  readonly state: "saved" | "saving" | "failed";
}

type Outcome = "saved" | "failed" | "timeout";

function isSameSet(a: LoggedSetSummary, b: LoggedSetSummary): boolean {
  return a.blockIndex === b.blockIndex && a.setNumber === b.setNumber;
}

function hasSameValues(a: LoggedSetSummary, b: LoggedSetSummary): boolean {
  return a.reps === b.reps && a.weightTenths === b.weightTenths && a.rpe === b.rpe;
}

function withRow(rows: readonly LoggerRow[], next: LoggerRow): readonly LoggerRow[] {
  return rows.some((row) => isSameSet(row, next))
    ? rows.map((row) => (isSameSet(row, next) ? next : row))
    : [...rows, next];
}

/** رد وصل بعد المهلة: الجولة في الحساب، فتظهر محفوظة ما لم تحل محلها أرقام أخرى. */
function withLateSave(rows: readonly LoggerRow[], saved: LoggedSetSummary): readonly LoggerRow[] {
  const current = rows.find((row) => isSameSet(row, saved));
  if (current !== undefined && !hasSameValues(current, saved)) return rows;
  return withRow(rows, { ...saved, state: "saved" });
}

/** الرفض وانقطاع الشبكة إخفاق واحد. إعادة التوجيه (جلسة انتهت) يكملها Next. */
async function sendSet(activityKey: string, row: LoggedSetSummary): Promise<Outcome> {
  const { blockIndex, setNumber, reps, weightTenths, rpe } = row;
  const weightKg = weightTenths / TENTHS_PER_KG;
  try {
    const input = { activityKey, blockIndex, setNumber, reps, weightKg, rpe };
    return (await logWorkoutSetInstantAction(input)).ok ? "saved" : "failed";
  } catch (error) {
    unstable_rethrow(error);
    return "failed";
  }
}

function withTimeout(sending: Promise<Outcome>, onLate: () => void): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      resolve("timeout");
    }, SAVE_TIMEOUT_MS);
    sending.then((outcome) => {
      clearTimeout(timer);
      if (late && outcome === "saved") onLate();
      resolve(outcome);
    }, reject);
  });
}

/** تنبيه المتصفح قبل إغلاق الصفحة أو تحديثها وفيها جولة لم يؤكد الخادم حفظها. */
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
 * على رقم الجولة نفسه. و`remove` لجولة لن يقبلها الخادم أبدًا، كتمرين أُنهي من نافذة أخرى.
 */
export function useSetSaver(activityKey: string, loggedSets: readonly LoggedSetSummary[]) {
  const [rows, setRows] = useState<readonly LoggerRow[]>(() =>
    loggedSets.map((row) => ({ ...row, state: "saved" })),
  );
  const [retrying, setRetrying] = useState(false);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const failed = rows.filter((row) => row.state === "failed");
  const unsaved = rows.filter((row) => row.state !== "saved").length;
  useLeaveWarning(unsaved > 0);
  useReportUnsaved(unsaved);

  function mark(row: LoggedSetSummary, state: LoggerRow["state"]): void {
    setRows((prev) => withRow(prev, { ...row, state }));
  }

  /** بالتتابع. جولة بلا رد توقف ما بعدها: الخادم يستقبلها بالدور، فلا ينتظر كلٌّ مهلة كاملة. */
  async function sendAll(batch: readonly LoggedSetSummary[]): Promise<void> {
    let stuck = false;
    for (const row of batch) {
      const outcome: Outcome = stuck
        ? "timeout"
        : await withTimeout(sendSet(activityKey, row), () => {
            setRows((prev) => withLateSave(prev, row));
          });
      stuck = outcome === "timeout";
      mark(row, outcome === "saved" ? "saved" : "failed");
    }
  }

  function send(batch: readonly LoggedSetSummary[]): void {
    inFlight.current = true;
    for (const row of batch) mark(row, "saving");
    startTransition(async () => {
      try {
        await sendAll(batch);
      } finally {
        inFlight.current = false;
        setRetrying(false);
      }
    });
  }

  return {
    rows,
    failed,
    pending,
    retrying,
    /** false إن كان حفظ سابق جاريًا، فلم تُسجَّل الجولة. */
    saveSet: (row: LoggedSetSummary): boolean => {
      if (inFlight.current) return false;
      send([row]);
      return true;
    },
    retry: () => {
      if (inFlight.current || failed.length === 0) return;
      setRetrying(true);
      send(failed);
    },
    remove: (target: LoggedSetSummary) => {
      setRows((prev) => prev.filter((row) => !(row.state === "failed" && isSameSet(row, target))));
    },
  };
}
