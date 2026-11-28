import { isAnnouncementLive, type SettingValues } from "@masar/domain";
import { whatsappUrl } from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";

/** شريط الإعلان جاهزًا للعرض: نصه ورابطه بلغة الزائر، ومفتاح إخفائه. */
export interface AnnouncementView {
  readonly text: string;
  readonly link: {
    readonly href: string;
    readonly label: string;
    readonly external: boolean;
  } | null;
  readonly dismissible: boolean;
  /** مفتاح الإخفاء في المتصفح: يتغير بتغير النص أو النافذة، فالإعلان الجديد يظهر لمن أخفى القديم. */
  readonly key: string;
}

const HASH_SEED = 5381;
const HASH_SHIFT = 5;
const HASH_RADIX = 36;

/** بصمة قصيرة غير تشفيرية (djb2) لمفتاح الإخفاء. */
function shortHash(text: string): string {
  let hash = HASH_SEED;
  for (const char of text) {
    hash = ((hash << HASH_SHIFT) + hash + (char.codePointAt(0) ?? 0)) | 0;
  }
  return (hash >>> 0).toString(HASH_RADIX);
}

interface AnnouncementInput {
  readonly settings: SettingValues;
  readonly dictionary: Dictionary;
  readonly locale: Locale;
  /** اليوم بتقويم النادي. */
  readonly today: string;
}

function linkOf({ settings, dictionary, locale }: AnnouncementInput): AnnouncementView["link"] {
  const setting = settings["site.announcement"];
  const label = setting.linkLabel[locale];
  if (setting.linkKind === "none" || label === "") {
    return null;
  }
  if (setting.linkKind === "whatsapp") {
    const href = whatsappUrl(settings["club.contact"], dictionary.location.whatsappMessage);
    return { href, label, external: true };
  }
  return { href: localizedPath(locale, setting.linkPath), label, external: false };
}

/**
 * الإعلان الساري اليوم من إعداد `site.announcement`، أو null: مطفأ، أو خارج نافذته، أو بلا نص بلغة
 * الزائر (لا يُعرض نص عربي في الصفحة الإنجليزية).
 */
export function announcementView(input: AnnouncementInput): AnnouncementView | null {
  const setting = input.settings["site.announcement"];
  const text = setting.text[input.locale];
  if (!isAnnouncementLive(setting, input.today) || text === "") {
    return null;
  }
  return {
    text,
    link: linkOf(input),
    dismissible: setting.dismissible,
    key: shortHash(`${setting.from}|${setting.to}|${setting.text.ar}`),
  };
}
