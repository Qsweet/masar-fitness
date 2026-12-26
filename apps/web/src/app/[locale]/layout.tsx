import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { RevealRoot } from "@/components/motion/reveal-root";
import { MAIN_CONTENT_ID } from "@/components/page-shell";
import { PreviewBar } from "@/components/preview-bar";
import { ScrollReset } from "@/components/scroll-reset";
import { StagingNote } from "@/components/staging-note";
import { TrackingRoot } from "@/components/tracking/tracking-root";
import { parseTheme, THEME_COOKIE } from "@/config/theme";
import { directionOf, isLocale, LOCALES } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { fontVariables } from "../fonts";
import { TEXT_FONT_TYPE, textFontPreloads } from "../text-font";
import "../text-font.css";
import "../globals.css";
import "../patterns.css";
import "../motion.css";

// الأسعار تُقرأ من القاعدة عند كل طلب، وسياسة أمان المحتوى تولّد nonce لكل طلب (القرار 14).
export const dynamic = "force-dynamic";
export const dynamicParams = false;

// لون شريط المتصفح على الجوال: أسود الترويسة (--ink في globals.css)
export const viewport: Viewport = { themeColor: "#0a0a0a", viewportFit: "cover" };

export function generateStaticParams(): { locale: string }[] {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const { name, shortName } = (await getSiteContent(locale)).dictionary.club;
  return { title: { default: name, template: `%s | ${shortName}` } };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const [{ dictionary, preview }, cookieStore] = await Promise.all([
    getSiteContent(locale),
    cookies(),
  ]);
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);
  return (
    // data-scroll-behavior: الانتقال بين الصفحات فوري، والتمرير الناعم للروابط داخل الصفحة فقط
    <html
      lang={locale}
      dir={directionOf(locale)}
      className={fontVariables}
      data-theme={theme}
      data-scroll-behavior="smooth"
    >
      <head>
        {/* أوزان النص فوق الطيّة تُحمَّل مسبقًا (القراران 111 و152)؛ خطا العناوين يحمّلهما next/font */}
        {textFontPreloads(locale).map((href) => (
          <link
            key={href}
            rel="preload"
            href={href}
            as="font"
            type={TEXT_FONT_TYPE}
            crossOrigin="anonymous"
          />
        ))}
      </head>
      <body>
        <a href={`#${MAIN_CONTENT_ID}`} className="skip-link">
          {dictionary.nav.skipToContent}
        </a>
        <PreviewBar target={preview} />
        <StagingNote rawIndexable={process.env.SITE_INDEXABLE} text={dictionary.staging} />
        {children}
        <ScrollReset />
        <RevealRoot />
        <TrackingRoot locale={locale} />
      </body>
    </html>
  );
}
