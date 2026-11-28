/**
 * تجميع إشعارات IndexNow في نافذة قصيرة (القرار 106): نشران أو تبديلان متتابعان خلال ثوانٍ يخرجان طلبًا
 * واحدًا بروابطهما بلا تكرار، بدل طلب لكل نقرة. في ذاكرة العملية وحدها: إعادة تشغيل الخادم تُسقط ما لم
 * يُرسل، والإشعار تعجيل لا شرط (الخريطة هي الأساس).
 */
export const INDEXNOW_WINDOW_MS = 10_000;

export interface IndexNowQueue {
  readonly add: (urls: readonly string[]) => void;
}

export interface QueueDeps {
  readonly windowMs: number;
  /** يجدول الإرسال بعد النافذة (setTimeout في الخادم، ومؤقت يدوي في الاختبار) */
  readonly schedule: (run: () => void, delayMs: number) => void;
  readonly flush: (urls: readonly string[]) => void;
}

export function createIndexNowQueue(deps: QueueDeps): IndexNowQueue {
  const pending = new Set<string>();
  let scheduled = false;
  return {
    add(urls) {
      for (const url of urls) {
        pending.add(url);
      }
      if (scheduled || pending.size === 0) {
        return;
      }
      scheduled = true;
      deps.schedule(() => {
        const batch = [...pending];
        pending.clear();
        scheduled = false;
        deps.flush(batch);
      }, deps.windowMs);
    },
  };
}
