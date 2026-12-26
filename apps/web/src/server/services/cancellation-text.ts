import "server-only";
import type { CancellationEmail } from "@masar/db";
import { SERVICE_TIME_ZONE } from "@masar/domain";
import { cancellationMailAr } from "@/i18n/dictionaries/cancellation-mail-ar";
import { cancellationMailEn } from "@/i18n/dictionaries/cancellation-mail-en";
import { formatDateTime, formatTime, formatWeekday } from "@/i18n/dates";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { orderPath } from "@/config/payments";
import { clubOrigin } from "../public-origin";

export interface MailContent {
  readonly sender: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** اسم العميل والباقة نصّان حرّان: لا يدخلان HTML إلا مهرَّبين. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
}

const PARAGRAPH = "margin:0 0 16px;line-height:1.7;";
const BUTTON =
  "display:inline-block;padding:12px 24px;border-radius:8px;background:#f5c518;color:#0b0b0d;font-weight:bold;text-decoration:none;";

function toHtml(lines: readonly string[], button: string, link: string, locale: Locale): string {
  const direction = locale === "ar" ? "rtl" : "ltr";
  const paragraphs = lines.map((line) => `<p style="${PARAGRAPH}">${escapeHtml(line)}</p>`);
  return [
    `<div lang="${locale}" dir="${direction}" style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1c2226;">`,
    ...paragraphs,
    `<p style="${PARAGRAPH}"><a href="${escapeHtml(link)}" style="${BUTTON}">${escapeHtml(button)}</a></p>`,
    "</div>",
  ].join("");
}

/** رسالة الإلغاء بلغة الطلب. رابطها صفحة الطلب نفسها كما في الإيصال: منها يحجز العميل موعدًا آخر. */
export function cancellationMail(order: CancellationEmail): MailContent {
  const locale: Locale = order.locale === "en" ? "en" : "ar";
  const copy = locale === "ar" ? cancellationMailAr : cancellationMailEn;
  const lines = [
    fill(copy.greeting, { name: order.customerName }),
    fill(order.private ? copy.privateSession : copy.session, {
      package: order.packageName[locale],
      day: formatWeekday(order.startsAt, SERVICE_TIME_ZONE, locale),
      time: formatTime(order.startsAt, SERVICE_TIME_ZONE, locale),
    }),
    copy.returned,
    ...(order.extendedUntil === null
      ? []
      : [
          fill(copy.extended, {
            date: formatDateTime(order.extendedUntil, SERVICE_TIME_ZONE, locale),
          }),
        ]),
    fill(copy.reference, { reference: order.reference }),
  ];
  const link = `${clubOrigin()}${localizedPath(locale, orderPath(order.publicToken))}`;
  return {
    sender: copy.sender,
    subject: copy.subject,
    text: [...lines, `${copy.button}: ${link}`].join("\n\n"),
    html: toHtml(lines, copy.button, link, locale),
  };
}
