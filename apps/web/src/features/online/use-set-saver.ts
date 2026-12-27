"use client";

import { useEffect, useRef, useState } from "react";
import type { LoggedSetSummary } from "@/server/online/twin";
import type { SaveSet } from "@/server/online/set-input";
import { logWorkoutSetInstantAction } from "@/server/online/twin-actions";
import { useReportUnsaved } from "./unsaved-sets";
import { REPLY_TIMEOUT_MS } from "./workout-limits";

const TENTHS_PER_KG = 10;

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

/** أكّدها الخادم، ولو بعد المهلة: تظهر محفوظة ما لم تحل محلها أرقام أخرى. */
function withConfirmed(rows: readonly LoggerRow[], saved: LoggedSetSummary): readonly LoggerRow[] {
  const current = rows.find((row) => isSameSet(row, saved));
  if (current !== undefined && !hasSameValues(current, saved)) return rows;
  return withRow(rows, { ...saved, state: "saved" });
}

/** الرفض وانقطاع الشبكة إخفاق واحد. والجلسة المنتهية ينقلها Next إلى الدخول بنفسه، والجولة لم تُحفظ. */
async function sendSet(
  save: SaveSet,
  activityKey: string,
  row: LoggedSetSummary,
): Promise<Outcome> {
  const { blockIndex, setNumber, reps, weightTenths, rpe } = row;
  const weightKg = weightTenths / TENTHS_PER_KG;
  try {
    const input = { activityKey, blockIndex, setNumber, reps, weightKg, rpe };
    return (await save(input)).ok ? "saved" : "failed";
  } catch {
    return "failed";
  }
}

function withTimeout(sending: Promise<Outcome>): Promise<Outcome> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve("timeout");
    }, REPLY_TIMEOUT_MS);
    void sending.then((outcome) => {
      clearTimeout(timer);
      resolve(outcome);
    });
  });
}

interface Sending {
  readonly row: LoggedSetSummary;
  readonly outcome: Promise<Outcome>;
}

/**
 * الطلبات التي لم يصل ردها. Next يرسل إجراءات الخادم واحدًا بعد الآخر، فطلب معلّق يحجز ما بعده: الجولة
 * المرسلة خلفه تنتظر دورها ولا تُرسل مرتين، ومتى أُفرج عنه حُفظت وتأكدت على سطرها.
 */
function useSendQueue(
  save: SaveSet,
  activityKey: string,
  onSaved: (row: LoggedSetSummary) => void,
) {
  const queue = useRef(new Map<string, Sending>());

  function send(row: LoggedSetSummary): Promise<Outcome> {
    const key = `${String(row.blockIndex)}-${String(row.setNumber)}`;
    const waiting = queue.current.get(key);
    if (waiting && hasSameValues(waiting.row, row)) return waiting.outcome;
    const outcome: Promise<Outcome> = sendSet(save, activityKey, row).then((result) => {
      if (queue.current.get(key)?.outcome === outcome) queue.current.delete(key);
      if (result === "saved") onSaved(row);
      return result;
    });
    queue.current.set(key, { row, outcome });
    return outcome;
  }

  return { send, isStalled: () => queue.current.size > 0 };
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

/** جولات الشاشة بحالاتها. */
function useRows(loggedSets: readonly LoggedSetSummary[]) {
  const [rows, setRows] = useState<readonly LoggerRow[]>(() =>
    loggedSets.map((row) => ({ ...row, state: "saved" })),
  );
  function mark(batch: readonly LoggedSetSummary[], state: LoggerRow["state"]): void {
    setRows((prev) => batch.reduce((next, row) => withRow(next, { ...row, state }), prev));
  }
  return { rows, setRows, mark };
}

/**
 * حفظ جولات التمرين بلا فقد (EA-064): الجولة تبقى ظاهرة بحالتها حتى يؤكدها الخادم. الإعادة آمنة لأنه يكتب
 * على رقم الجولة نفسه. `busy` ينتهي بالمهلة لا بانتهاء الطلب (كما يفعل `useTransition`)، فطلب معلّق لا
 * يوقف التسجيل: ما بعده يظهر «لم تُحفظ» فورًا.
 */
export function useSetSaver(
  activityKey: string,
  loggedSets: readonly LoggedSetSummary[],
  save: SaveSet = logWorkoutSetInstantAction,
) {
  const { rows, setRows, mark } = useRows(loggedSets);
  const [retrying, setRetrying] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const queue = useSendQueue(save, activityKey, (row) => {
    setRows((prev) => withConfirmed(prev, row));
  });
  const failed = rows.filter((row) => row.state === "failed");
  const unsaved = rows.filter((row) => row.state !== "saved").length;
  useLeaveWarning(unsaved > 0);
  useReportUnsaved(unsaved);

  /** بالتتابع، حتى أول جولة بلا رد: ما بعدها يدخل الدور خلفها بلا انتظار مهلة أخرى. */
  async function sendAll(batch: readonly LoggedSetSummary[]): Promise<void> {
    let isStuck = false;
    for (const row of batch) {
      const sending = queue.send(row);
      const outcome: Outcome = isStuck ? "timeout" : await withTimeout(sending);
      isStuck = outcome === "timeout";
      if (outcome !== "saved") mark([row], "failed");
    }
  }

  async function run(batch: readonly LoggedSetSummary[]): Promise<void> {
    inFlight.current = true;
    setBusy(true);
    mark(batch, "saving");
    await sendAll(batch);
    inFlight.current = false;
    setBusy(false);
    setRetrying(false);
  }

  return {
    rows,
    failed,
    busy,
    retrying,
    /** false إن كان حفظ سابق جاريًا، فلم تُسجَّل الجولة. */
    saveSet: (row: LoggedSetSummary): boolean => {
      if (inFlight.current) return false;
      if (queue.isStalled()) {
        mark([row], "failed");
        void queue.send(row);
      } else {
        void run([row]);
      }
      return true;
    },
    retry: () => {
      if (inFlight.current || failed.length === 0) return;
      setRetrying(true);
      void run(failed);
    },
    /** من الشاشة وحدها. */
    remove: (target: LoggedSetSummary) => {
      setRows((prev) => prev.filter((row) => !(row.state === "failed" && isSameSet(row, target))));
    },
  };
}
