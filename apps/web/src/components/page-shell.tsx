import { visibleSections, type SettingValues } from "@masar/domain";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { defaultDictionary, type Dictionary } from "@/i18n/dictionaries";
import { getSiteContent } from "@/server/content/site-content";
import { localizedPath, type Locale } from "@/i18n/locales";
import { hasVisibleBlog } from "@/server/blog";
import { cartCount } from "@/server/cart/codec";
import { readCart } from "@/server/cart/cookie";
import { isCheckoutEnabled } from "@/server/checkout/flag";
import { isComplaintsEnabled } from "@/server/complaints/flag";
import { onlineLinkVisible } from "@/server/online/config";
import { isStoreOpen } from "@/server/store/queries";
import { pageTracking } from "@/server/tracking/page-tracking";
import type { CartLinkView } from "./cart/cart-link";
import { CART_PATH, ROUTES } from "@/config/routes";
import { parseTheme, THEME_COOKIE, type ThemeMode } from "@/config/theme";
import { whatsappUrl } from "@/content/site/club-links";
import { AnnouncementBar } from "./announcement-bar";
import { announcementView } from "./announcement-view";
import { clubToday, hoursView } from "./home/hours-view";
import { ChatButton } from "./chat-button";
import { MAIN_CONTENT_ID } from "./main-content-id";
import { MobileBar, type MobileBarAction } from "./mobile-bar";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { TabBar } from "./tab-bar";
import { cx } from "@/lib/cx";
import styles from "./page-shell.module.css";

interface PageShellProps {
  readonly locale: Locale;
  /** مسار الصفحة بلا بادئة لغة (مثل ‎/memberships‎). */
  readonly path: string;
  /** وجهة زر اللغة حين لا ترجمة للصفحة (المدونة)؛ غائب: الصفحة نفسها باللغة الأخرى. */
  readonly alternatePath?: string | undefined;
  /** الصفحة فيها قسم اشتراكات (#plans): زر الترويسة ينقل إليه بدل صفحة الاشتراكات. */
  readonly hasPlans?: boolean;
  /**
   * فعل شريط الشراء فوق شريط التبويب على الهاتف في صفحة بلا قسم اشتراكات (صفحة الاشتراك الواحد).
   * `null` بلا أي شريط سفلي (صفحات الشراء: نموذجها هو الفعل). صفحة فيها قسم اشتراكات لها شريطها الخاص.
   */
  readonly mobileAction?: MobileBarAction | null;
  /** للصفحة شريط ثابت خاص على الهاتف (إجمالي السلة): زر المحادثة العائم لا يُعرض فوقه على الهاتف. */
  readonly ownPhoneBar?: boolean;
  /** زر واتساب العائم؛ `false` لصفحة لا يُغطّى محتواها ولها رابط واتساب ثابت. */
  readonly floatingChat?: boolean;
  /**
   * واجهة داكنة أول الصفحة تمر الترويسة فوقها. على الهاتف تملأ ما بقي من أول شاشة تحت الأشرطة العليا
   * أيًا كان ارتفاعها (الشبكة في page-shell.module.css).
   */
  readonly hero?: ReactNode;
  readonly children: ReactNode;
}

export { MAIN_CONTENT_ID };

type PhoneBar = "plans" | "quick" | "none";

/** الشريط الثابت فوق شريط التبويب: شراء قسم الاشتراكات، أو فعل الصفحة، أو لا شيء. */
function phoneBarOf(hasPlans: boolean, action: MobileBarAction | null | undefined): PhoneBar {
  if (hasPlans) {
    return "plans";
  }
  return action === null || action === undefined ? "none" : "quick";
}

/** رابط السلة في الترويسة والشراء مفتوح وفيها شيء (القرار 175): العدد من الكوكي بعد فكّه فقط، بلا قراءة قاعدة. */
async function cartLink(locale: Locale): Promise<CartLinkView | null> {
  if (!isCheckoutEnabled()) {
    return null;
  }
  const count = cartCount(await readCart());
  if (count === 0) {
    return null;
  }
  return {
    href: localizedPath(locale, CART_PATH),
    count,
    label: defaultDictionary(locale).cart.link.one,
  };
}

/** قسم الأسئلة ظاهر في الرئيسية، ولا يخلو من أسئلة السياسات: رابط ‎#faq‎ في التذييل لا يشير إلى فراغ. */
function hasFaqSection(settings: SettingValues): boolean {
  return visibleSections(settings["home.sections"]).includes("faq");
}

interface ShellContent {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  readonly settings: SettingValues;
  /** اليوم بتقويم النادي: الأوقات السارية ونافذة شريط الإعلان. */
  readonly today: string;
}

/** شريط الإعلان إن سرى اليوم بلغة الزائر. */
function Announcement(content: ShellContent) {
  const view = announcementView(content);
  return view === null ? null : (
    <AnnouncementBar view={view} labels={content.dictionary.announcement} />
  );
}

/** التذييل بمحتواه المنشور: الإعدادات، والأوقات السارية، ورابط الأسئلة حين يظهر قسمها. */
async function ShellFooter({
  showBlog,
  ...content
}: ShellContent & { readonly showBlog: boolean }) {
  const { locale, dictionary, settings, today } = content;
  return (
    <SiteFooter
      locale={locale}
      showBlog={showBlog}
      showFaq={hasFaqSection(settings)}
      showComplaints={isComplaintsEnabled()}
      checkoutEnabled={isCheckoutEnabled()}
      trackingActive={(await pageTracking()) !== null}
      dictionary={dictionary}
      settings={settings}
      hours={hoursView(settings["club.hours"], dictionary, locale, today)}
      theme={await visitorTheme()}
    />
  );
}

/** زر واتساب العائم، إلا في صفحة أطفأته. */
function ShellChat({
  show = true,
  dictionary,
  settings,
  phoneBar,
  tabs,
}: ShellContent & {
  readonly show: boolean | undefined;
  readonly phoneBar: PhoneBar;
  readonly tabs: boolean;
}) {
  const href = whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage);
  return show ? (
    <ChatButton label={dictionary.chat} href={href} phoneBar={phoneBar} tabs={tabs} />
  ) : null;
}

/** المحتوى: ومعه الواجهة صفًّا أول من شبكة أول شاشة على الهاتف. */
function Main({ hero, children }: Pick<PageShellProps, "hero" | "children">) {
  if (hero === undefined) {
    return <main id={MAIN_CONTENT_ID}>{children}</main>;
  }
  return (
    <main id={MAIN_CONTENT_ID} className={styles.withHero}>
      {hero}
      <div>{children}</div>
    </main>
  );
}

/** مظهر الزائر من الكوكي، ليرسم الخادم زر التبديل كما سيكون في المتصفح. */
async function visitorTheme(): Promise<ThemeMode> {
  return parseTheme((await cookies()).get(THEME_COOKIE)?.value);
}

/**
 * إطار كل صفحة: شريط الإعلان إن سرى، ثم الترويسة والمحتوى والتذييل، وعلى الهاتف شريط التبويب السفلي
 * (إلا في صفحات الشراء). الصفحة تمرر مسارها ليعمل تبديل اللغة والتبويب النشط بلا JavaScript.
 */
export async function PageShell({
  locale,
  path,
  alternatePath,
  hasPlans = false,
  children,
  mobileAction,
  ownPhoneBar = false,
  floatingChat,
  hero,
}: PageShellProps) {
  const { dictionary, settings } = await getSiteContent(locale);
  const content: ShellContent = { locale, dictionary, settings, today: clubToday(new Date()) };
  const showTabs = mobileAction !== null;
  const phoneBar = phoneBarOf(hasPlans, mobileAction);
  // رابط المدونة لا يظهر ما دامت بلا مقال ظاهر بلغة الزائر (لا صفحة فارغة ولا رابط إلى 404)
  // ورابط المتجر كذلك: بلا عرض شريك مفعّل لا رابط إلى صفحة «قريبًا»
  const [showBlog, showStore] = await Promise.all([hasVisibleBlog(locale), isStoreOpen()]);
  const showOnline = onlineLinkVisible();
  return (
    <>
      <Announcement {...content} />
      <SiteHeader
        locale={locale}
        path={path}
        alternatePath={alternatePath}
        joinHref={hasPlans ? "#plans" : localizedPath(locale, ROUTES.memberships)}
        showOnline={showOnline}
        showStore={showStore}
        cart={await cartLink(locale)}
        overDarkHero={hero !== undefined}
        dictionary={dictionary}
      />
      <Main hero={hero}>{children}</Main>
      <ShellFooter {...content} showBlog={showBlog} />
      <ShellChat
        {...content}
        show={floatingChat}
        phoneBar={phoneBar}
        tabs={showTabs || ownPhoneBar}
      />
      {phoneBar === "quick" && mobileAction !== undefined && mobileAction !== null ? (
        <MobileBar label={dictionary.quickBar} action={mobileAction} />
      ) : null}
      {showTabs ? (
        <TabBar locale={locale} path={path} showOnline={showOnline} dictionary={dictionary} />
      ) : null}
      <div
        className={cx(styles.spacer, showTabs && styles.tabs, styles[phoneBar])}
        aria-hidden="true"
      />
    </>
  );
}
