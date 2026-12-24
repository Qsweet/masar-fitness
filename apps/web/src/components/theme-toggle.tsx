"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { parseTheme, THEME_COOKIE, type ThemeMode } from "@/config/theme";
import styles from "./theme-toggle.module.css";

const ONE_YEAR_SECONDS = 31_536_000;

interface ThemeToggleProps {
  /** المظهر الذي رسمه الخادم من الكوكي: أول رسم في المتصفح يطابقه، فلا اختلاف ترطيب */
  readonly serverTheme: ThemeMode;
  readonly toLightLabel: string;
  readonly toDarkLabel: string;
}

function readDomTheme(): ThemeMode {
  return parseTheme(document.documentElement.dataset.theme);
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    observer.disconnect();
  };
}

/**
 * زر التبديل الفوري بين الوضع الليلي والنهاري: يحدّث `data-theme` على الجذر ويحفظ الاختيار
 * في كوكي طرف أول (`masar_theme`) ليُقرأ على الخادم بلا وميض ولا سكربت مضمَّن (CSP).
 */
export function ThemeToggle({ serverTheme, toLightLabel, toDarkLabel }: ThemeToggleProps) {
  const theme = useSyncExternalStore(subscribe, readDomTheme, () => serverTheme);

  function toggle() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${String(ONE_YEAR_SECONDS)}; SameSite=Lax`;
  }

  const isDark = theme === "dark";
  const label = isDark ? toLightLabel : toDarkLabel;

  return (
    <button
      type="button"
      className={styles.toggle}
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={!isDark}
    >
      <Icon name={isDark ? "sun" : "moon"} />
    </button>
  );
}
