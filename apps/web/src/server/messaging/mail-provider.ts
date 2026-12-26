import "server-only";

/** مستقبِل البريد (`ONLINE_MAIL_URL`): Resend بجسمه، وغيره يأخذ قالبًا باسمه. */
const RESEND_HOST = "api.resend.com";
const DEFAULT_MAIL_FROM = "يلا ستارت — مسار الأبطال <noreply@mastersway.co>";
const ADDRESS = /<([^<>]+)>\s*$/;

export function isResend(mailUrl: string): boolean {
  return new URL(mailUrl).hostname.toLowerCase() === RESEND_HOST;
}

/** المرسِل المضبوط كاملًا، باسمه وعنوانه. */
export function mailFrom(): string {
  const configured = process.env.ONLINE_MAIL_FROM?.trim() ?? "";
  return configured === "" ? DEFAULT_MAIL_FROM : configured;
}

/** العنوان الموثَّق نفسه باسم مرسِل آخر: رسالة النادي لا تصل باسم يلا ستارت. */
export function mailFromAs(name: string): string {
  const from = mailFrom();
  return `${name} <${ADDRESS.exec(from)?.[1] ?? from}>`;
}
