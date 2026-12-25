"use client";

import { useEffect, useRef, type RefObject } from "react";

/** الزر المعطَّل أو المزال أثناء الحفظ يُسقط التركيز إلى الصفحة: بعد الانتهاء يعود إلى `target`. */
export function useRestoreFocus(busy: boolean, target: RefObject<HTMLElement | null>): void {
  const wasBusy = useRef(false);
  useEffect(() => {
    const finished = wasBusy.current && !busy;
    wasBusy.current = busy;
    const { activeElement } = document;
    if (finished && (activeElement === null || activeElement === document.body)) {
      target.current?.focus({ preventScroll: true });
    }
  }, [busy, target]);
}
