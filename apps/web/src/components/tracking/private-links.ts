import { isPrivatePage, isUnrecordedPage } from "./private-pages";
import { isRecording } from "./vendors/clarity";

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
 * هل تقود النقرة، في النافذة نفسها، من صفحة خاصة إلى صفحة عامة من الموقع؟ مستند الصفحة الخاصة بلا وسوم ولا شريط
 * موافقة، وسياسته لا تفتح مضيفاتها، والتنقل الداخلي يبقيه: فتبقى الزيارة بلا قياس بعدها.
 */
export function leavesPrivatePage(
  click: ClickKeys,
  link: LinkTarget,
  page: Pick<Location, "href" | "origin">,
): boolean {
  return (
    opensHere(click, link) &&
    link.origin === page.origin &&
    isPrivatePage(page.href) &&
    !isPrivatePage(link.href)
  );
}

/** والتسجيل المحمَّل لا يدخل صفحة لا تُسجَّل: تُفتح صفحةً كاملة بلا Clarity (القرار 215). */
export function leadsToUnrecordedPage(click: ClickKeys, link: LinkTarget, origin: string): boolean {
  return opensHere(click, link) && link.origin === origin && isUnrecordedPage(link.href);
}

/** نقرة الرابط التي توافق `applies` تحميل كامل. على `window` في طور الالتقاط: قبل موجّه Next وقبل أي مستمع آخر. */
function openInFull(applies: (click: MouseEvent, link: LinkTarget) => boolean): () => void {
  const onClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(link instanceof HTMLAnchorElement)) {
      return;
    }
    const { href, target, origin } = link;
    if (applies(event, { href, target, origin, download: link.hasAttribute("download") })) {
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

/**
 * التنقل الداخلي يكتب العنوان الجديد (`pushState`) قبل أن تعمل أي شيفرة لنا، والوسم المحمَّل يراقبه. لذلك رابط
 * الصفحة الخاصة يُفتح صفحةً جديدة كاملة بلا وسوم، فلا تراه مستمعات الوسوم أيضًا. يرجع دالة الإزالة.
 */
export function guardPrivateLinks(tagsLoaded: () => boolean): () => void {
  return openInFull(
    (click, link) =>
      (tagsLoaded() && leadsToPrivatePage(click, link, window.location.origin)) ||
      (isRecording() && leadsToUnrecordedPage(click, link, window.location.origin)),
  );
}

/** الخروج من صفحة خاصة إلى صفحة عامة تحميل كامل، فيعود القياس وشريط الموافقة معها. يرجع دالة الإزالة. */
export function guardPrivateExit(): () => void {
  return openInFull((click, link) => leavesPrivatePage(click, link, window.location));
}
