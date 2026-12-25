"use client";

import { useSyncExternalStore } from "react";
import { foldsCookie, parseFolds, readFoldsCookie, toggleFold } from "./nav-folds";

const CHANGED = "masar:nav-folds";

function subscribe(notify: () => void): () => void {
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
  };
}

/**
 * المجموعات المطوية وتبديلها. المصدر الكوكي نفسه، فالشريط الجانبي والدرج يتفقان، والخادم يرسم
 * الحالة ذاتها (`initial` من كوكي الطلب) فلا وميض بعد التحميل.
 */
export function useNavFolds(initial: string): {
  readonly folds: ReadonlySet<string>;
  readonly toggle: (id: string) => void;
} {
  const value = useSyncExternalStore(
    subscribe,
    () => readFoldsCookie(document.cookie),
    () => initial,
  );
  const folds = parseFolds(value);
  const toggle = (id: string) => {
    document.cookie = foldsCookie(toggleFold(folds, id), window.location.protocol === "https:");
    window.dispatchEvent(new Event(CHANGED));
  };
  return { folds, toggle };
}
