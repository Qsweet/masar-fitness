import { useSyncExternalStore } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

const SLOW_CONNECTIONS: readonly unknown[] = ["slow-2g", "2g"];

/** «توفير البيانات» أو شبكة 2G فأبطأ. `connection` في Chromium وحده وغائب عن أنواع DOM القياسية فيُقرأ بحذر. */
export function savesData(connection: unknown): boolean {
  return (
    typeof connection === "object" &&
    connection !== null &&
    (Reflect.get(connection, "saveData") === true ||
      SLOW_CONNECTIONS.includes(Reflect.get(connection, "effectiveType")))
  );
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

function snapshot(): boolean {
  return (
    !window.matchMedia(REDUCED_MOTION).matches && !savesData(Reflect.get(navigator, "connection"))
  );
}

/** على الخادم وقبل التحميل: لا فيديو (الصورة الثابتة وحدها). */
function serverSnapshot(): boolean {
  return false;
}

/** هل يُشغَّل فيديو الخلفية؟ لا مع تقليل الحركة ولا مع توفير البيانات ولا على شبكة 2G. */
export function useMotionAllowed(): boolean {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
