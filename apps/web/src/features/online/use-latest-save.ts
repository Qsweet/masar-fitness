"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState } from "react";

type SaveStatus = "idle" | "saving" | "retrying" | "failed";

/**
 * حفظ في الخلفية لآخر قيمة كاملة (تقرير فحص، قائمة): نتيجة الطلب الأقدم لا تغيّر حالة الأحدث، والإعادة ترسل
 * القيمة نفسها. لا يصلح لتعديل نسبي كزيادة عدّاد.
 */
export function useLatestSave<T>(save: (input: T) => Promise<{ readonly saved: boolean }>) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const latest = useRef<{ readonly input: T } | null>(null);

  async function run(entry: { readonly input: T }, during: SaveStatus): Promise<void> {
    latest.current = entry;
    setStatus(during);
    let saved = false;
    try {
      ({ saved } = await save(entry.input));
    } catch (error) {
      unstable_rethrow(error);
    }
    if (latest.current === entry) setStatus(saved ? "idle" : "failed");
  }

  return {
    failed: status === "failed",
    retrying: status === "retrying",
    send: (input: T) => {
      void run({ input }, "saving");
    },
    retry: () => {
      if (latest.current && status === "failed") void run({ ...latest.current }, "retrying");
    },
    /** فحص جديد: لا تنبيه عن تقرير لم يعد معروضًا. */
    reset: () => {
      latest.current = null;
      setStatus("idle");
    },
  };
}

export type LatestSave = Pick<ReturnType<typeof useLatestSave>, "failed" | "retrying" | "retry">;
