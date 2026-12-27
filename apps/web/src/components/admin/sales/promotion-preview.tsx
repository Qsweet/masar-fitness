"use client";

import { useEffect, useRef, useState } from "react";
import type { PromotionPreviewView } from "@/server/admin/sales/promotion-preview-view";
import { SettingsSection } from "../ui/section";
import styles from "./promotion-preview.module.css";

export type PreviewPromotion = (formData: FormData) => Promise<PromotionPreviewView | null>;

export interface PreviewLabels {
  readonly title: string;
  readonly footnote: string;
  readonly loading: string;
  readonly failed: string;
}

/** مهلة بعد آخر ضغطة قبل سؤال الخادم. */
const DEBOUNCE_MS = 300;

/**
 * يقرأ النموذج المحيط كما هو عند كل تغيير ويسأل الخادم. ردّ قديم يصل متأخرًا يُهمل. بلا JavaScript لا
 * يظهر، والحفظ كما كان.
 */
function usePreview(action: PreviewPromotion, failed: string) {
  const anchor = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<PromotionPreviewView | null>(null);
  const [pending, setPending] = useState(true);
  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (form === null || form === undefined) {
      return;
    }
    let latest = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const ticket = (latest += 1);
      let answer: PromotionPreviewView | null;
      try {
        answer = await action(new FormData(form));
      } catch {
        answer = null;
      }
      if (ticket === latest) {
        setView(answer ?? { message: failed, lines: [] });
        setPending(false);
      }
    };
    const schedule = () => {
      latest += 1;
      setPending(true);
      clearTimeout(timer);
      timer = setTimeout(() => void ask(), DEBOUNCE_MS);
    };
    schedule();
    form.addEventListener("input", schedule);
    form.addEventListener("change", schedule);
    return () => {
      latest += 1;
      clearTimeout(timer);
      form.removeEventListener("input", schedule);
      form.removeEventListener("change", schedule);
    };
  }, [action, failed]);
  return { anchor, view, pending };
}

function Lines({ view }: { readonly view: PromotionPreviewView }) {
  return (
    <>
      {view.message === undefined ? null : <p>{view.message}</p>}
      <ul className={styles.previewLines}>
        {view.lines.map((line) => (
          <li key={line.id}>
            <p>{line.text}</p>
            {line.warning === undefined ? null : (
              <p className={styles.previewWarning}>{line.warning}</p>
            )}
          </li>
        ))}
      </ul>
      {view.more === undefined ? null : <p>{view.more}</p>}
    </>
  );
}

export function PromotionPreview({
  action,
  labels,
}: {
  readonly action: PreviewPromotion;
  readonly labels: PreviewLabels;
}) {
  const { anchor, view, pending } = usePreview(action, labels.failed);
  return (
    <SettingsSection title={labels.title} testId="promotion-preview">
      <div ref={anchor} aria-live="polite" aria-busy={pending} className={styles.preview}>
        {view === null ? <p>{labels.loading}</p> : <Lines view={view} />}
      </div>
      <p className={styles.previewNote}>{labels.footnote}</p>
    </SettingsSection>
  );
}
