"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CONSENT_CHANGED, readConsent } from "./consent-cookie";
import { rememberLanding } from "./landing";
import { loadSinks } from "./load-sinks";
import { guardPrivateLinks } from "./private-links";
import { isPrivatePage, isUnrecordedPage, withoutPreferences } from "./private-pages";
import { addSink, hasSinks, newEventId, track } from "./track";
import type { ClientProvider } from "./types";
import { expireVendorCookies } from "./vendor-cookies";
import { isRecording } from "./vendors/clarity";
import { updateGoogleConsent } from "./vendors/google";
import { withdrawOpenaiConsent } from "./vendors/openai";
import { trackContactClicks } from "./contact-clicks";

interface TagLoaderProps {
  readonly providers: readonly ClientProvider[];
  readonly nonce: string | undefined;
}

/**
 * محمّل الوسوم (ADMIN_A5_TRACKING §3.2): تُحمَّل الوسوم التي يسمح بها اختيار الزائر، أو كلها إن لم
 * يختر (القرار 216). أي تغيير بعد التحميل (سحبًا أو توسعة) يحدّث Consent Mode ثم يعيد تحميل الصفحة،
 * فلا يبقى وسم محمَّل لفئة سُحبت ولا وسم بنصف إعداد. `page_view` مع كل تنقل.
 */
export function TagLoader({ providers, nonce }: TagLoaderProps) {
  const pathname = usePathname();
  const consentRef = useRef(readConsentSafe());

  useEffect(() => {
    rememberLanding(window.location.href, document.title);
    const load = () => {
      const consent = consentRef.current;
      if (consent !== null && !hasSinks() && !isPrivatePage(window.location.href)) {
        hidePreferences();
        loadSinks(providers, consent, nonce).forEach(addSink);
      }
    };
    load();
    const onChange = () => {
      const before = consentRef.current;
      const after = readConsent();
      consentRef.current = after;
      if (after === null) {
        return;
      }
      // كوكيات المنصات للفئة المسحوبة تُمحى ولو لم يُحمَّل وسم في هذه الصفحة (القرار 89-8)
      const expired = expireVendorCookies(document, window.location.hostname, before, after);
      if (hasSinks() || expired.length > 0) {
        // السحب يصل Google قبل إعادة التحميل؛ والصفحة الجديدة تحمّل ما بقي مسموحًا وحده
        updateGoogleConsent(after);
        withdrawOpenaiConsent(after);
        window.location.reload();
        return;
      }
      load();
    };
    window.addEventListener(CONSENT_CHANGED, onChange);
    return () => {
      window.removeEventListener(CONSENT_CHANGED, onChange);
    };
  }, [providers, nonce]);

  useEffect(() => guardPrivateLinks(hasSinks), []);

  useEffect(() => trackContactClicks(), []);

  useEffect(() => {
    if (isPrivatePage(window.location.href)) {
      // تنقل بغير رابط (الروابط يسبقها `guardPrivateLinks`): وسم محمَّل لا يبقى في صفحة خاصة
      if (hasSinks()) {
        window.location.reload();
      }
      return;
    }
    if (isRecording() && isUnrecordedPage(window.location.href)) {
      window.location.reload();
      return;
    }
    hidePreferences();
    track("page_view", { eventId: newEventId() });
  }, [pathname]);

  return null;
}

/** العنوان الظاهر هو ما تقرؤه الوسوم: الصفحة رُسمت بقيمه فلا تحتاجها بعد ذلك. */
function hidePreferences(): void {
  const clean = withoutPreferences(window.location.href);
  if (clean !== null) {
    window.history.replaceState(window.history.state, "", clean);
  }
}

/** على الخادم لا `document`: الموافقة تُقرأ في المتصفح وحده. */
function readConsentSafe() {
  return typeof document === "undefined" ? null : readConsent();
}
