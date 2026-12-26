import type { JsonObject } from "@/server/json-ld";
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
  /** ما تصفه الصفحة نفسها (خدمة، النادي مكانًا)؛ الأول كيانها الرئيسي. */
  readonly nodes?: readonly JsonObject[];
}

/**
 * البيانات المنظَّمة لصفحة محتوى مباشرة تحت الرئيسية (القرار 102): WebPage جزء من الموقع ومسار تنقلها،
 * بمعرّفات ‎`<رابط الصفحة>#webpage`‎ و‎`#breadcrumb`‎ كبقية الصفحات الداخلية.
 */
export function PageJsonLd(props: PageJsonLdProps) {
  const { locale, dictionary, path, title, description } = props;
  return (
    <JsonLd
      data={pageGraph(
        siteIdentity(locale, dictionary.club.name),
        {
          path,
          title,
          description,
          crumbs: pageCrumbs(dictionary, title, path),
        },
        props.nodes,
      )}
    />
  );
}
