import { ATTRIBUTION_PARAMS, CLICK_ID_PARAMS, type Consent } from "@masar/domain";
import { isPrivatePage, withoutPreferences } from "./private-pages";

/**
 * صفحة دخول الزائر من إعلان (القرار 210). التنقل الداخلي يبدّل العنوان، فمن وافق بعد صفحة الهبوط كان إعلانه يُفقد.
 * تبقى في ذاكرة الصفحة وحدها: لا كوكي ولا تخزين ولا إرسال قبل الموافقة، وتزول بإغلاق الصفحة أو إعادة تحميلها.
 */
interface Landing {
  readonly href: string;
  readonly title: string;
}

/** `undefined`: لم تُقرأ بعد. `null`: الدخول بلا إعلان، أو من صفحة خاصة. */
let landing: Landing | null | undefined;

function withoutHash(href: string): string {
  const url = new URL(href);
  url.hash = "";
  return url.toString();
}

/** أول نداء في عمر الصفحة وحده يُحسب. */
export function rememberLanding(href: string, title: string): void {
  if (landing !== undefined) {
    return;
  }
  const { searchParams } = new URL(href);
  const fromCampaign = ATTRIBUTION_PARAMS.some((name) => searchParams.has(name));
  landing =
    fromCampaign && !isPrivatePage(href)
      ? { href: withoutHash(withoutPreferences(href) ?? href), title }
      : null;
}

/** معاملات رابط الدخول، أو معاملات الصفحة الحالية إن لم يكن الدخول من إعلان. */
export function landingSearch(current: string): string {
  return landing ? new URL(landing.href).search : current;
}

/**
 * صفحة الدخول التي لم يرها وسم حُمّل في صفحة بعدها، أو null إن كان الزائر ما زال فيها. بلا موافقة الإعلانات
 * تُحذف معرّفات النقر من العنوان، وتبقى معاملات الحملة.
 */
export function missedLanding(consent: Consent): Landing | null {
  if (!landing || withoutHash(window.location.href) === landing.href) {
    return null;
  }
  const url = new URL(landing.href);
  if (!consent.ads) {
    for (const name of CLICK_ID_PARAMS) {
      url.searchParams.delete(name);
    }
  }
  const fromCampaign = ATTRIBUTION_PARAMS.some((name) => url.searchParams.has(name));
  return fromCampaign ? { href: url.toString(), title: landing.title } : null;
}
