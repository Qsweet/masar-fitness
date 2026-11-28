import { displaySaudiPhone, type Localized, type SettingValues } from "@masar/domain";
import type { Locale } from "@/i18n/locales";

/**
 * روابط النادي ونصوص عنوانه مشتقةً من إعداد `club.contact` (ADMIN_A3_CONTENT §5.1): مصدر واحد للهاتف
 * وواتساب والعنوان والخريطة في التذييل والتواصل وصفحة الموقع والبيانات المنظَّمة وروابط الشراء، فتغيير
 * الرقم من اللوحة يسري في كل رابط.
 */
export type ClubContact = SettingValues["club.contact"];

/** رابط محادثة واتساب النادي برسالة جاهزة (‎wa.me‎ بالرقم بلا علامة +). */
export function whatsappUrl(contact: ClubContact, message: string): string {
  return `https://wa.me/${whatsappDigits(contact)}?text=${encodeURIComponent(message)}`;
}

export function whatsappDigits(contact: ClubContact): string {
  return contact.whatsapp.replace(/\D/g, "");
}

/** رابط الاتجاهات: ما أدخله المالك، وإلا اتجاهات خرائط Google بالإحداثيات. */
export function directionsUrl(contact: ClubContact): string {
  if (contact.directionsUrl !== "") {
    return contact.directionsUrl;
  }
  const destination = `${contact.latitude},${contact.longitude}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

const SEPARATORS: Readonly<Record<Locale, string>> = { ar: "، ", en: ", " };

/** العنوان سطرًا واحدًا: «4870 الطريق الدائري الغربي، 8177، حي الرحاب، بريدة 52581». */
export function addressLine(contact: ClubContact, locale: Locale): string {
  return `${contact.street[locale]}${SEPARATORS[locale]}${contact.locality[locale]} ${contact.postalCode}`;
}

export function phoneHref(contact: ClubContact): string {
  return `tel:${contact.phone}`;
}

/** الهاتف كما يُكتب محليًا: «016 324 0111». */
export function phoneDisplay(contact: ClubContact): string {
  return displaySaudiPhone(contact.phone);
}

/** نص بلغة الزائر، والعربي (المرجع) حين لا ترجمة. */
export function localizedText(text: Localized, locale: Locale): string {
  return text[locale] === "" ? text.ar : text[locale];
}

/** لغة النص المعروض فعلًا: العربي حين سقطت الترجمة إليه (لوسم `lang`). */
export function textLocale(text: Localized, locale: Locale): Locale {
  return text[locale] === "" ? "ar" : locale;
}
