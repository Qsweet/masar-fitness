"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import type { AnnouncementView } from "./announcement-view";
import styles from "./announcement-bar.module.css";

const STORAGE_KEY = "masar.announcement.dismissed";
const CHANGE_EVENT = "masar:announcement";

/** الإخفاء يُحفظ في جلسة المتصفح وحدها (لا كوكي ولا خادم): تفضيل عرض لا بيانات شخصية. */
function dismissedKey(): string {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function dismiss(key: string): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, key);
  } catch {
    // تخزين الجلسة مغلق (تصفح خاص): الإعلان يبقى ظاهرًا
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

interface AnnouncementBarProps {
  readonly view: AnnouncementView;
  readonly labels: { readonly label: string; readonly dismiss: string };
}

/**
 * شريط الإعلان أعلى الصفحة (ADMIN_A3_CONTENT §5.3): نص ورابط اختياري من اللوحة (نص الرابط المطابق للإعلان
 * يُكتب مرة واحدة، رابطًا)، يُرسم على الخادم فيظهر
 * بلا JavaScript، ومعها زر إخفاء يحفظ الاختيار في جلسة المتصفح. ليس ثابتًا: لا يغطي الترويسة.
 */
export function AnnouncementBar({ view, labels }: AnnouncementBarProps) {
  const dismissed = useSyncExternalStore(subscribe, dismissedKey, () => "");
  if (view.dismissible && dismissed === view.key) {
    return null;
  }
  const { link } = view;
  return (
    <aside className={styles.bar} aria-label={labels.label} data-testid="announcement-bar">
      <p className={styles.text}>
        {link?.label === view.text ? null : <span>{view.text}</span>}
        {link === null ? null : link.external ? (
          <a href={link.href} rel="noopener noreferrer" className={styles.link}>
            {link.label}
          </a>
        ) : (
          <Link href={link.href} className={styles.link}>
            {link.label}
          </Link>
        )}
      </p>
      {view.dismissible ? (
        <button
          type="button"
          className={styles.dismiss}
          aria-label={labels.dismiss}
          onClick={() => {
            dismiss(view.key);
          }}
        >
          <Icon name="close" />
        </button>
      ) : null}
    </aside>
  );
}
