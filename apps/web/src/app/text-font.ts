import regular from "@/assets/fonts/ibm-plex-sans-arabic-core-400-normal.woff2";
import medium from "@/assets/fonts/ibm-plex-sans-arabic-core-500-normal.woff2";
import strong from "@/assets/fonts/ibm-plex-sans-arabic-core-600-normal.woff2";
import type { Locale } from "@/i18n/locales";

/**
 * ملفات خط النص المحمّلة مسبقًا في الموقع العام (القراران 111 و152): 400 (الفقرات) و500 (تنقل الترويسة
 * وتبديل اللغة و«حسابي») و600 (الأزرار وعناوين البطاقات)، وهي ما يُرسم به نص عربي فوق الطيّة. بلا تحميل
 * 500 مسبقًا يصل بعد أول رسم فتنزاح الترويسة. الروابط هي المجزّأة نفسها التي يكتبها البناء في
 * `text-font.css`، فالتحميل المسبق والوجه ملف واحد. اللوحة لا تستورد هذه الوحدة فلا تحمّل شيئًا مسبقًا.
 */
const TEXT_FONT_PRELOADS: readonly string[] = [regular, medium, strong];
/** الصفحة الإنجليزية لا يُرسم فيها بهذا الخط إلا اسم اللغة في زر التبديل: تُنزّله حين ترسمه، بلا تحميل مسبق. */
export function textFontPreloads(locale: Locale): readonly string[] {
  return locale === "ar" ? TEXT_FONT_PRELOADS : [];
}
export const TEXT_FONT_TYPE = "font/woff2";
