"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import styles from "./section-reveal.module.css";

const VIEWPORT_TRIGGER = 0.94;
const OBSERVER_THRESHOLD = 0.08;

/**
 * كشف سلس للأقسام عند التمرير بـ IntersectionObserver خفيف وخصائص GPU فقط (transform + opacity).
 * آمن تماماً لـ SSR و LCP: العناصر الظاهرة فوق الطيّة لا تُخفى أبداً، ويحترم prefers-reduced-motion.
 */
export function SectionReveal({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "hidden" | "shown">("idle");

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setState("shown");
      return;
    }
    if (el.getBoundingClientRect().top < window.innerHeight * VIEWPORT_TRIGGER) {
      setState("shown");
      return;
    }
    setState("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState("shown");
          observer.disconnect();
        }
      },
      { threshold: OBSERVER_THRESHOLD, rootMargin: "0px 0px -36px 0px" },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cx(
        styles.reveal,
        state === "hidden" && styles.hidden,
        state === "shown" && styles.shown,
      )}
    >
      {children}
    </div>
  );
}

/** شريط تقدم التمرير الذهبي الرفيع في أعلى الشاشة (يعمل بـ CSS Scroll Timeline بدون أي حمل JS). */
export function ScrollProgressBar() {
  return <div className={styles.scrollBar} aria-hidden="true" />;
}
