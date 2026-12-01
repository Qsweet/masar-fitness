"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./section-reveal.module.css";

const VIEWPORT_TRIGGER = 0.94;
const OBSERVER_THRESHOLD = 0.08;

/**
 * كشف سلس للأقسام عند التمرير بـ IntersectionObserver بدون أي إعادة رسم React (Zero Re-renders)
 * وبخصائص GPU فقط (transform + opacity). آمن لـ SSR و LCP ويحترم prefers-reduced-motion.
 */
export function SectionReveal({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      el.getBoundingClientRect().top < window.innerHeight * VIEWPORT_TRIGGER
    ) {
      el.dataset.reveal = "shown";
      return;
    }
    el.dataset.reveal = "hidden";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          el.dataset.reveal = "shown";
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
    <div ref={ref} className={styles.reveal}>
      {children}
    </div>
  );
}

/** شريط تقدم التمرير الذهبي الرفيع في أعلى الشاشة (يعمل بـ CSS Scroll Timeline بدون أي حمل JS). */
export function ScrollProgressBar() {
  return <div className={styles.scrollBar} aria-hidden="true" />;
}
