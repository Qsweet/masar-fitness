import regular from "@/assets/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2";
import medium from "@/assets/fonts/ibm-plex-sans-arabic-arabic-500-normal.woff2";
import strong from "@/assets/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2";

/**
 * ملفات خط النص المحمّلة مسبقًا في الموقع العام (القراران 111 و152): 400 (الفقرات) و500 (تنقل الترويسة
 * وتبديل اللغة و«حسابي») و600 (الأزرار وعناوين البطاقات)، وهي ما يُرسم به نص عربي فوق الطيّة. بلا تحميل
 * 500 مسبقًا يصل بعد أول رسم فتنزاح الترويسة. الروابط هي المجزّأة نفسها التي يكتبها البناء في
 * `text-font.css`، فالتحميل المسبق والوجه ملف واحد. اللوحة لا تستورد هذه الوحدة فلا تحمّل شيئًا مسبقًا.
 */
export const TEXT_FONT_PRELOADS: readonly string[] = [regular, medium, strong];
export const TEXT_FONT_TYPE = "font/woff2";
