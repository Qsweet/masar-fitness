/** تقنيع البريد الإلكتروني للامتثال لنظام حماية البيانات الشخصية السعودي (PDPL المادة 11). */
export function maskEmail(email: string): string {
  const atIndex = email.indexOf("@");
  if (atIndex <= 1) return "***";
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  return `${local.slice(0, 2)}***${domain}`;
}
