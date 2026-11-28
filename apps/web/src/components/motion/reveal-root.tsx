"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { runCountUp } from "./count-up";
import { startReveal } from "./reveal";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * يشغّل الظهور عند التمرير للصفحة كلها (القرار 112): مكوّن واحد في تخطيط الموقع العام، يعيد المسح عند
 * كل تنقل داخل التطبيق. لا يرسم شيئًا.
 */
export function RevealRoot() {
  const pathname = usePathname();
  useEffect(
    () =>
      startReveal(document, {
        reducedMotion: window.matchMedia(REDUCED_MOTION).matches,
        viewportHeight: window.innerHeight,
        createObserver: (callback, options) => new IntersectionObserver(callback, options),
        onCountUp: (element) => {
          runCountUp(element, {
            now: () => performance.now(),
            requestFrame: (callback) => {
              requestAnimationFrame(callback);
            },
          });
        },
      }),
    [pathname],
  );
  return null;
}
