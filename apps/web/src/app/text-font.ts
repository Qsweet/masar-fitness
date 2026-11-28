import regular from "@/assets/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2";
import strong from "@/assets/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2";

/**
 * ملفا خط النص المحمّلان مسبقًا في الموقع العام (القرار 111): الوزن 400 (الفقرات والتنقل) و600 (الأزرار
 * والسطر التعريفي وعناوين البطاقات)، وهما كل ما يُرسم به نص عربي فوق الطيّة. الروابط هي المجزّأة نفسها
 * التي يكتبها البناء في `text-font.css`، فالتحميل المسبق والوجه ملف واحد. الوزن 500 (التسميات) لا يُحمَّل
 * مسبقًا: يُنزَّل حين يُرسم به نص. اللوحة لا تستورد هذه الوحدة فلا تحمّل شيئًا مسبقًا.
 */
export const TEXT_FONT_PRELOADS: readonly string[] = [regular, strong];
export const TEXT_FONT_TYPE = "font/woff2";
