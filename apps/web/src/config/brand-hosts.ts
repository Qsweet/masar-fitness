/**
 * مضيفا العلامتين (القرار 144): النادي على `SITE_URL`، ويلا ستارت على `YALLA_START_DOMAIN` حين يُضبط.
 * ملف نقي بلا خادم ليستعمله الوسيط (`proxy.ts`) وفحص الإقلاع والخادم معًا. ترويسة `Host` لا تدخل أي
 * رابط أبدًا: تُقارَن بالمضيفين المضبوطين فقط، والرابط يُبنى من الإعداد.
 */
export type RequestBrand =
  | "club"
  /** ‎www.‎ النادي (أو الاسم المجرد إن كان `SITE_URL` على www): يُحوَّل إلى أصله */
  | "club-alias"
  | "yalla"
  /** اسم آخر ليلا ستارت: يُحوَّل إلى مضيفها المعتمد كي تبقى الكوكي على مضيف واحد */
  | "yalla-alias"
  /** عنوان الجهاز: فحوص الصحة والنشر من داخل الحاوية. صفحات بلا جلسات حين يكون الموقع عامًا */
  | "loopback"
  /** مضيف مجهول: 404 حين يكون الموقع عامًا، ولا يُبنى عليه رابط */
  | "other";

export interface BrandHosts {
  /** أصل النادي: `SITE_URL` كما ضُبط، أو نص فارغ إن غاب (الإقلاع يرفض غيابه) */
  readonly clubOrigin: string;
  readonly clubHost: string;
  /** أصل يلا ستارت، وهو أصل النادي حين لا مضيف مستقل */
  readonly yallaOrigin: string;
  /** null: لا مضيف مستقل، والعلامتان على `SITE_URL` */
  readonly yallaHost: string | null;
}

/** كوكيا يلا ستارت، باسميهما الآمن (https) والمحلي. */
export const ONLINE_SESSION_COOKIES = {
  secure: "__Host-masar_online_session",
  local: "masar_online_session",
} as const;
export const ONLINE_PURCHASE_COOKIES = {
  secure: "__Host-masar_online_purchase",
  local: "masar_online_purchase",
} as const;

/** جلسة التجربة المجانية (القرار 184): مستقلة عن جلسة الاشتراك، ولا تفتحها. */
export const ONLINE_TRIAL_COOKIES = {
  secure: "__Host-masar_online_trial",
  local: "masar_online_trial",
} as const;

/** أسماء يلا ستارت المعروفة: تُستقبل وتُحوَّل فقط، ولا يُبنى عليها رابط. */
const YALLA_ALIASES: readonly string[] = ["start.mastersway.co", "yallastart.co"];
const WWW = "www.";

const LOOPBACK = /^(?:localhost|(?:.+\.)localhost|127(?:\.[0-9]{1,3}){3}|\[::1\])$/u;
const HOST_HEADER = /^([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)\.?(?::[0-9]{1,5})?$/u;
const DOMAIN_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/u;
const MAX_DOMAIN_LENGTH = 253;

/** اسم المضيف من الترويسة بلا منفذ، أو نص فارغ لأي صيغة أخرى (قائمة، مسار، بيانات دخول). */
export function hostnameOf(header: string | null | undefined): string {
  return HOST_HEADER.exec((header ?? "").trim().toLowerCase())?.[1] ?? "";
}

/** اسم نطاق كامل بحروف صغيرة، أو null: لا بروتوكول ولا منفذ ولا مسار ولا عنوان IP. */
export function parseDomain(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  const labels = value.split(".");
  const valid =
    value.length <= MAX_DOMAIN_LENGTH &&
    labels.length > 1 &&
    labels.every((label) => DOMAIN_LABEL.test(label)) &&
    !/^[0-9]+$/u.test(labels.at(-1) ?? "");
  return valid ? value : null;
}

function parseSite(siteUrl: string | undefined): URL | null {
  return siteUrl !== undefined && URL.canParse(siteUrl) ? new URL(siteUrl) : null;
}

/** المضيفان من الإعداد. البروتوكول والمنفذ من `SITE_URL`، فيعمل المضيفان محليًا أيضًا. */
export function brandHosts(
  siteUrl: string | undefined,
  yallaDomain: string | null | undefined,
): BrandHosts {
  const site = parseSite(siteUrl);
  const clubHost = site?.hostname ?? "";
  const clubOrigin = site === null ? "" : (siteUrl ?? "").replace(/\/+$/u, "");
  const domain = parseDomain(yallaDomain);
  if (site === null || domain === null || domain === clubHost) {
    return { clubOrigin, clubHost, yallaOrigin: clubOrigin, yallaHost: null };
  }
  const port = site.port === "" ? "" : `:${site.port}`;
  return {
    clubOrigin,
    clubHost,
    yallaOrigin: `${site.protocol}//${domain}${port}`,
    yallaHost: domain,
  };
}

/**
 * هل للموقع عنوان عام؟ التطوير والاختبارات والمعاينة على عنوان الجهاز (`SITE_URL`) يُفتح فيها الموقع بأي
 * مضيف كما كان. القرار من الإعداد لا من `NODE_ENV`: المعاينة بناء إنتاجي بعنوان جهاز.
 */
export function isPublicSite({ clubHost }: BrandHosts): boolean {
  return clubHost !== "" && !LOOPBACK.test(clubHost);
}

function withoutWww(host: string): string {
  return host.startsWith(WWW) ? host.slice(WWW.length) : host;
}

function aliasBrand(hosts: BrandHosts, host: string): RequestBrand {
  const bare = withoutWww(host);
  if (hosts.yallaHost !== null && bare === withoutWww(hosts.yallaHost)) return "yalla-alias";
  if (bare === withoutWww(hosts.clubHost)) return "club-alias";
  if (YALLA_ALIASES.includes(bare)) return "yalla-alias";
  return LOOPBACK.test(host) ? "loopback" : "other";
}

export function requestBrand(hosts: BrandHosts, header: string | null | undefined): RequestBrand {
  const host = hostnameOf(header);
  if (host === "") return "other";
  if (host === hosts.yallaHost) return "yalla";
  return host === hosts.clubHost ? "club" : aliasBrand(hosts, host);
}

/** مضيف لا نعرفه، مسموح في التطوير والمعاينة وحدهما. */
function isPrivateVisit(hosts: BrandHosts, brand: RequestBrand): boolean {
  return !isPublicSite(hosts) && (brand === "other" || brand === "loopback");
}

/** المضيف الذي تُكتب عليه جلسة الموظف والعضو والشريك وتُقبل. */
export function holdsClubSessions(hosts: BrandHosts, brand: RequestBrand): boolean {
  return brand === "club" || isPrivateVisit(hosts, brand);
}

/** المضيف الذي تُكتب عليه جلسة يلا ستارت وتُقبل: مضيفها المستقل، أو مضيف النادي حين لا مضيف لها. */
export function holdsYallaSessions(hosts: BrandHosts, brand: RequestBrand): boolean {
  if (hosts.yallaHost === null) return holdsClubSessions(hosts, brand);
  return brand === "yalla" || isPrivateVisit(hosts, brand);
}
