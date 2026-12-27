import { isPrivatePage } from "./private-pages";
import { newEventId, track } from "./track";

/** محادثة برقم. ‎`wa.me/?text=`‎ بلا رقم مشاركة نتيجة مع صديق، لا تواصل مع النادي. */
const CHAT_LINK = /^https:\/\/wa\.me\/\d+(?:[?#]|$)/u;

export function isWhatsappChat(href: string): boolean {
  return CHAT_LINK.test(href);
}

/**
 * كل رابط واتساب في الموقع يُقاس من مكان واحد، فالزر الجديد يُقاس بلا إضافة. يُرسل اسم الحدث وحده:
 * نص الرسالة في الرابط قد يحمل اسم الزائر، فلا يصل أي منصة. يرجع دالة الإزالة.
 */
export function trackWhatsappClicks(): () => void {
  const onClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (
      link instanceof HTMLAnchorElement &&
      isWhatsappChat(link.href) &&
      !isPrivatePage(window.location.href)
    ) {
      track("whatsapp_click", { eventId: newEventId() });
    }
  };
  window.addEventListener("click", onClick, { capture: true });
  return () => {
    window.removeEventListener("click", onClick, { capture: true });
  };
}
