"use client";

import { useSyncExternalStore } from "react";
import { MAIN_CONTENT_ID } from "@/components/main-content-id";
import { PageIntro } from "@/components/page-intro";
import { ButtonLink, buttonClass } from "@/components/ui/button-link";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { whatsappUrl } from "@/content/site/club-links";
import { DEFAULT_LOCALE, directionOf, isLocale, localizedPath, type Locale } from "@/i18n/locales";
import { systemAr, systemEn } from "@/i18n/system-copy";
import { cx } from "@/lib/cx";
import styles from "./[locale]/error.module.css";
import { fontVariables } from "./fonts";
import "./text-font.css";
import "./globals.css";
import "./patterns.css";

interface GlobalErrorProps {
  /** يعيد جلب مكوّنات الخادم ثم يعيد العرض. */
  readonly retry: () => void;
}

const ROOT_PATH = "/";

function subscribe(): () => void {
  return () => undefined;
}

/** لغة الرابط الحالي: المقطع الأول إن كان لغة معروفة، وإلا العربية (الافتراضية، بلا بادئة). */
function localeOfPath(pathname: string): Locale {
  const first = pathname.split("/")[1] ?? "";
  return isLocale(first) ? first : DEFAULT_LOCALE;
}

/**
 * عطل في التخطيط الجذري نفسه (القرار 108): هذه الصفحة تحل محل التخطيط، فتحمل وسمَي html وbody وأنماط
 * الموقع وخطه بنفسها، بدل صفحة Next الافتراضية الإنجليزية بلا هوية. النص من نصوص النظام الافتراضية (القاعدة
 * قد تكون سبب العطل)، بلغة الرابط: العربية ما لم يبدأ المسار بلغة أخرى. على الخادم لا رابط يُقرأ، فالعربية.
 */
export default function GlobalError({ retry }: GlobalErrorProps) {
  const pathname = useSyncExternalStore(
    subscribe,
    () => window.location.pathname,
    () => ROOT_PATH,
  );
  const locale = localeOfPath(pathname);
  const dictionary = locale === "en" ? systemEn : systemAr;

  return (
    <html lang={locale} dir={directionOf(locale)} className={fontVariables}>
      <body>
        <title>{dictionary.error.title}</title>
        <main id={MAIN_CONTENT_ID}>
          <PageIntro title={dictionary.error.title} lead={dictionary.error.lead} />
          <div className={cx("container", styles.actions)}>
            <button
              type="button"
              onClick={() => {
                retry();
              }}
              className={buttonClass("primary")}
            >
              {dictionary.error.retry}
            </button>
            <ButtonLink
              href={whatsappUrl(CONTACT_DEFAULT, dictionary.location.whatsappMessage)}
              variant="outline"
              external
            >
              {dictionary.location.whatsapp}
            </ButtonLink>
            <ButtonLink href={localizedPath(locale)} variant="outline">
              {dictionary.notFound.home}
            </ButtonLink>
          </div>
        </main>
      </body>
    </html>
  );
}
