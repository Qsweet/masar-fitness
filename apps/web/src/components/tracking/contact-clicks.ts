import type { TrackEvent } from "@masar/domain";
import { PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import { isPrivatePage } from "./private-pages";
import { newEventId, track } from "./track";

/** محادثة برقم. ‎`wa.me/?text=`‎ بلا رقم مشاركة نتيجة مع صديق، لا تواصل مع النادي. */
const CHAT_LINK = /^https:\/\/wa\.me\/\d+(?:[?#]|$)/u;
/** «الاتجاهات» و«افتح الخريطة»: رابط خرائط Google أو رابطه المختصر. */
const MAP_LINK = /^https:\/\/(?:maps\.app\.goo\.gl\/|(?:www\.)?google\.com\/maps)/u;

/** نوع التواصل الذي يفتحه الرابط، أو null لغيره. */
export function contactEvent(href: string): TrackEvent | null {
  if (CHAT_LINK.test(href)) {
    return "whatsapp_click";
  }
  if (href.startsWith("tel:")) {
    return "phone_click";
  }
  return MAP_LINK.test(href) ? "directions_click" : null;
}

const LOCALE_PREFIX = /^\/(?:ar|en)(?=\/|$)/u;
/** ما تتحدث عنه الصفحة، بمفاتيح نموذج الاستفسار نفسها. التأهيل ليس هنا: صفحته لا تُقاس أصلًا. */
const INTEREST_BY_PATH: readonly (readonly [string, string])[] = [
  [PROGRAM_ROUTES.personalTraining, "personalTraining"],
  ["/checkout/personal-training", "personalTraining"],
  [PROGRAM_ROUTES.swimming, "swimming"],
  [ROUTES.memberships, "membership"],
];

export function pageInterest(pathname: string): string | undefined {
  const path = pathname.replace(LOCALE_PREFIX, "");
  return INTEREST_BY_PATH.find(([prefix]) => path.startsWith(prefix))?.[1];
}

/**
 * كل رابط واتساب أو هاتف أو خريطة يُقاس من مكان واحد، فالزر الجديد يُقاس بلا إضافة. يُرسل اسم الحدث وخدمة
 * الصفحة وحدهما: نص الرسالة في الرابط قد يحمل اسم الزائر، فلا يصل أي منصة. يرجع دالة الإزالة.
 */
export function trackContactClicks(): () => void {
  const onClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || isPrivatePage(window.location.href)) {
      return;
    }
    const name = contactEvent(link.href);
    if (name !== null) {
      const interest = pageInterest(window.location.pathname);
      track(name, { eventId: newEventId(), ...(interest === undefined ? {} : { interest }) });
    }
  };
  window.addEventListener("click", onClick, { capture: true });
  return () => {
    window.removeEventListener("click", onClick, { capture: true });
  };
}
