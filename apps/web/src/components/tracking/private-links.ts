import { isPrivatePage } from "./private-pages";

const PRIMARY_BUTTON = 0;

type ClickKeys = Pick<
  MouseEvent,
  "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented"
>;
type LinkTarget = Pick<HTMLAnchorElement, "href" | "target" | "origin"> & {
  readonly download: boolean;
};

/** نقرة تفتح الرابط في هذه النافذة نفسها. Enter على الرابط يصل نقرةً بالزر الأول. */
function opensHere(click: ClickKeys, link: LinkTarget): boolean {
  const modified = click.metaKey || click.ctrlKey || click.shiftKey || click.altKey;
  return (
    !click.defaultPrevented &&
    !modified &&
    click.button === PRIMARY_BUTTON &&
    !link.download &&
    (link.target === "" || link.target === "_self")
  );
}

/** هل تقود النقرة، في النافذة نفسها، من صفحة فيها وسوم إلى صفحة خاصة من الموقع؟ */
export function leadsToPrivatePage(click: ClickKeys, link: LinkTarget, origin: string): boolean {
  return opensHere(click, link) && link.origin === origin && isPrivatePage(link.href);
}

/**
 * التنقل الداخلي يكتب العنوان الجديد (`pushState`) قبل أن تعمل أي شيفرة لنا، والوسم المحمَّل يراقبه. لذلك رابط
 * الصفحة الخاصة يُفتح صفحةً جديدة كاملة بلا وسوم. على `window` في طور الالتقاط: قبل موجّه Next وقبل مستمعي
 * الوسوم، فلا تراه هي أيضًا. يرجع دالة الإزالة.
 */
export function guardPrivateLinks(tagsLoaded: () => boolean): () => void {
  const onClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement) || !tagsLoaded()) {
      return;
    }
    const { href, target, origin } = link;
    const facts = { href, target, origin, download: link.hasAttribute("download") };
    if (leadsToPrivatePage(event, facts, window.location.origin)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.location.assign(href);
    }
  };
  window.addEventListener("click", onClick, { capture: true });
  return () => {
    window.removeEventListener("click", onClick, { capture: true });
  };
}
