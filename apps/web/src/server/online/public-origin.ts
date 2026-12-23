/**
 * مضيف يلا ستارت المستقل (`YALLA_START_DOMAIN`، كما يقرؤه الوسيط في proxy.ts) أصلًا للروابط العامة،
 * أو null حين لا يُضبط فتُخدَّم يلا ستارت على `SITE_URL`.
 */
export function standaloneYallaOrigin(): string | null {
  const domain = process.env.YALLA_START_DOMAIN?.trim().toLowerCase();
  return domain ? `https://${domain}` : null;
}
