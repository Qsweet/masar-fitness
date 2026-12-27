import "server-only";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { formatDateTime } from "@/i18n/dates";
import { trialDaysText, trialSessionsText } from "@/i18n/dictionaries/trial-ar";
import { trialMailAr } from "@/i18n/dictionaries/trial-mail-ar";
import { fill } from "@/i18n/fill";
import { sarAmountText } from "../../messaging/amount-text";
import { yallaOrigin } from "../../public-origin";
import { CLAIM_MINUTES } from "../claims";

const TIME_ZONE = "Asia/Riyadh";
const TEXT_STYLE = "margin:0 0 16px;line-height:1.7;color:#475569;";
const BUTTON_STYLE =
  "display:inline-block;padding:12px 24px;border-radius:999px;background:#a6e22e;color:#11181c;font-weight:bold;text-decoration:none;";

export interface TrialMailContent {
  readonly subject: string;
  readonly html: string;
}

/** «العرض الساري»: من عرض أنشأه النادي، محسوبًا وقت الإرسال. */
export interface TrialPromotion {
  readonly program: string;
  readonly priceMinor: number;
  readonly wasMinor: number;
}

const ENTITIES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

/** اسم البرنامج نص حر من اللوحة: لا يدخل HTML إلا مهرَّبًا. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ENTITIES[char] ?? char);
}

const paragraph = (line: string) => `<p style="${TEXT_STYLE}">${escapeHtml(line)}</p>`;

function mail(
  subject: string,
  lines: readonly string[],
  button: { readonly label: string; readonly url: string },
  after: readonly string[] = [],
): TrialMailContent {
  const html = [
    '<div lang="ar" dir="rtl" style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#f4f6f9;color:#1c2226;border-radius:16px;">',
    ...lines.map(paragraph),
    `<p style="margin:0 0 20px;"><a href="${button.url}" style="${BUTTON_STYLE}">${button.label}</a></p>`,
    ...after,
    "</div>",
  ].join("");
  return { subject, html };
}

export function trialEndLabel(expiresAt: Date): string {
  return formatDateTime(expiresAt, TIME_ZONE, "ar");
}

const trialUrl = () => `${yallaOrigin()}${YALLA_TRIAL_PATH}`;

/** الرمز بعد # كما في رابط الدخول: لا يصل إلى سجل ولا إلى خادم قبل ضغط الزر. */
export function trialLinkMail(token: string, days: number): TrialMailContent {
  const { subject, lines, button, ignore } = trialMailAr.link;
  const values = { days: trialDaysText(days), minutes: String(CLAIM_MINUTES) };
  return mail(
    subject,
    lines.map((line) => fill(line, values)),
    { label: button, url: `${trialUrl()}/open#${token}` },
    [paragraph(ignore)],
  );
}

/** لا رمز في الرسالتين: من فقد جلسته يطلب رابطًا جديدًا من الصفحة نفسها. */
export function trialWelcomeMail(expiresAt: Date, sessions: number): TrialMailContent {
  const { subject, lines, button } = trialMailAr.welcome;
  const values = { end: trialEndLabel(expiresAt), sessions: trialSessionsText(sessions) };
  return mail(
    subject,
    lines.map((line) => fill(line, values)),
    { label: button, url: trialUrl() },
  );
}

function offerLines(promotion: TrialPromotion | null): string[] {
  const copy = trialMailAr.offers;
  const plans = `<p style="${TEXT_STYLE}">${copy.plans} <a href="${yallaOrigin()}/online#subscribe" style="color:#1c2226;">${copy.plansLink}</a></p>`;
  const offer =
    promotion === null
      ? []
      : [
          paragraph(
            fill(copy.promotion, {
              program: promotion.program,
              price: sarAmountText(promotion.priceMinor),
              was: sarAmountText(promotion.wasMinor),
            }),
          ),
        ];
  return [plans, ...offer, paragraph(copy.why)];
}

/** `offers`: موافقة صاحبها على ذكر الباقات. بلاها الرسالة خبر النهاية وحده. */
export function trialEndingMail(
  expiresAt: Date,
  offers: { readonly promotion: TrialPromotion | null } | null,
): TrialMailContent {
  const { subject, lines, button } = trialMailAr.ending;
  const values = { end: trialEndLabel(expiresAt) };
  return mail(
    fill(subject, values),
    lines.map((line) => fill(line, values)),
    { label: button, url: trialUrl() },
    offers === null ? [] : offerLines(offers.promotion),
  );
}
