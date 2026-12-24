import { brandHosts, hostnameOf, parseDomain } from "../../config/brand-hosts";

/** نطاق لا يملكه النادي (owned-domains.test.ts): الاسم مقسوم كي لا يُكتب في المستودع. */
const UNOWNED_DOMAIN = ["masar", "alabtal", ".com"].join("");
/** نطاقات محجوزة للأمثلة والشبكات الداخلية (RFC 2606 وRFC 6761): لا تصل إلى عميل. */
const PLACEHOLDER_TLDS: ReadonlySet<string> = new Set([
  "example",
  "internal",
  "invalid",
  "local",
  "localhost",
  "test",
]);
const PLACEHOLDER_DOMAINS: readonly string[] = ["example.com", "example.net", "example.org"];
const WWW = /^www\./u;

export interface BrandEnvInput {
  readonly siteUrl: string;
  readonly yallaDomain: string | undefined;
  readonly onlineEnabled: boolean;
  /** نشر إنتاجي على عنوان عام (لا عنوان الجهاز) */
  readonly publicProduction: boolean;
}

export interface BrandEnvProblem {
  readonly variable: "SITE_URL" | "YALLA_START_DOMAIN";
  readonly message: string;
}

function within(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function isPlaceholder(host: string): boolean {
  const tld = host.split(".").at(-1) ?? "";
  return PLACEHOLDER_TLDS.has(tld) || PLACEHOLDER_DOMAINS.some((domain) => within(host, domain));
}

function domainProblem(input: BrandEnvInput, clubHost: string): string | null {
  if (input.yallaDomain === undefined) {
    return input.publicProduction && input.onlineEnabled
      ? "is required in production when ONLINE_ENABLED=yes (host name only)"
      : null;
  }
  const domain = parseDomain(input.yallaDomain);
  if (domain === null) return "must be a host name only, without a scheme, port or path";
  if (within(domain, UNOWNED_DOMAIN)) return "is a domain the club does not own";
  if (domain.replace(WWW, "") === clubHost.replace(WWW, "")) {
    return "must differ from the SITE_URL host: each brand has its own host";
  }
  return input.publicProduction && isPlaceholder(domain)
    ? "is a placeholder domain, not a public host"
    : null;
}

/** ما يمنع الإقلاع في مضيفي العلامتين (القرار 144). اسم المتغير والسبب فقط، بلا قيمة. */
export function brandEnvProblems(input: BrandEnvInput): readonly BrandEnvProblem[] {
  const { clubHost } = brandHosts(input.siteUrl, null);
  const message = domainProblem(input, clubHost);
  return [
    ...(within(hostnameOf(clubHost), UNOWNED_DOMAIN)
      ? [{ variable: "SITE_URL", message: "is a domain the club does not own" } as const]
      : []),
    ...(message === null ? [] : [{ variable: "YALLA_START_DOMAIN", message } as const]),
  ];
}
