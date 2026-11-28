import type { Locale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { Contact } from "./contact";
import { clubToday, hoursView } from "./hours-view";

/**
 * قسم «تواصل معنا» لصفحة خارج الرئيسية: يقرأ المحتوى المنشور (أو المعاين) نفسه، فالعنوان والهاتف والأوقات
 * واحدة في كل صفحة. `getSiteContent` بذاكرة الطلب: لا قراءة إضافية.
 */
export async function ContactSection({ locale }: { readonly locale: Locale }) {
  const { dictionary, settings } = await getSiteContent(locale);
  const hours = hoursView(settings["club.hours"], dictionary, locale, clubToday(new Date()));
  return (
    <Contact
      locale={locale}
      dictionary={dictionary}
      contact={settings["club.contact"]}
      hours={hours}
    />
  );
}
