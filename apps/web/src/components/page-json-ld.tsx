import { JsonLd } from "@/components/json-ld";
import { pageCrumbs } from "@/content/crumbs";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { siteIdentity } from "@/server/site-identity";
import { pageGraph } from "@/server/structured-data-pages";

interface PageJsonLdProps {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** مسار الصفحة بلا لغة */
  readonly path: string;
  /** عنوان الصفحة الظاهر (h1): اسمها في مسار التنقل */
  readonly title: string;
  readonly description: string;
}

/**
 * البيانات المنظَّمة لصفحة محتوى مباشرة تحت الرئيسية (القرار 102): WebPage جزء من الموقع ومسار تنقلها،
 * بمعرّفات ‎`<رابط الصفحة>#webpage`‎ و‎`#breadcrumb`‎ كبقية الصفحات الداخلية.
 */
export function PageJsonLd({ locale, dictionary, path, title, description }: PageJsonLdProps) {
  return (
    <JsonLd
      data={pageGraph(siteIdentity(locale, dictionary.club.name), {
        path,
        title,
        description,
        crumbs: pageCrumbs(dictionary, title, path),
      })}
    />
  );
}
