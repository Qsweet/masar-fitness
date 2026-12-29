/**
 * Microsoft Clarity (القرار 215) بطابور شيفرته الرسمية، وموافقته بـ`consentv2`
 * (https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-consent-api-v2).
 * يسجّل حركة الصفحة، فلا يصله منا إلا اسم الحدث: لا مبلغ ولا مرجع طلب ولا جوال.
 */
import type { Consent, IntegrationConfig } from "@masar/domain";
import type { Sink } from "../types";
import { injectScript, type ClarityStub } from "./globals";

const TAG = "https://www.clarity.ms/tag/";

let recording = false;

/** هل حُمّل التسجيل في هذا المستند؟ لا يُسأل `window`: قد يضعه وسم آخر داخل حاوية GTM. */
export function isRecording(): boolean {
  return recording;
}

function createStub(): ClarityStub {
  const queue: unknown[] = [];
  const stub = ((...args: unknown[]) => {
    queue.push(args);
  }) as ClarityStub;
  stub.q = queue;
  return stub;
}

export function loadClarity(
  config: IntegrationConfig,
  consent: Consent,
  nonce: string | undefined,
): Sink | null {
  const { projectId } = config;
  if (projectId === undefined) {
    return null;
  }
  if (window.clarity === undefined) {
    window.clarity = createStub();
    injectScript(`${TAG}${projectId}`, nonce);
  }
  recording = true;
  const clarity = window.clarity;
  clarity("consentv2", {
    ad_Storage: consent.ads ? "granted" : "denied",
    analytics_Storage: consent.analytics ? "granted" : "denied",
  });
  return {
    send: (call) => {
      // Clarity يتابع تنقل الصفحات بنفسه. والدالة تُقرأ من window: سكربته يستبدل الطابور بعد تحميله
      if (call.event !== "page_view") {
        (window.clarity ?? clarity)("event", call.event);
      }
    },
  };
}
