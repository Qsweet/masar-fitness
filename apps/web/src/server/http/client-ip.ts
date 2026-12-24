import "server-only";

/** المفتاح حين لا يصل عنوان: كل الطلبات بلا عنوان تشترك في حدّ واحد، وهذا الاتجاه الآمن. */
export const UNKNOWN_CLIENT_IP = "unknown";
/** أطول عنوان IPv6 نصيًا 45 محرفًا؛ أطول من ذلك ليس عنوانًا. */
const MAX_IP_LENGTH = 45;
const IP_SHAPE = /^[0-9A-Fa-f:.]+$/;

/**
 * عنوان العميل من `X-Forwarded-For`: الموقع لا يُكشف إلا خلف Caddy (deploy/compose.yml)، وCaddy
 * يكتب عنوان من اتصل به، وNext يملؤه بعنوان المقبس إن غاب. القيمة الأخيرة هي ما رآه أقرب وسيط،
 * فلا يستطيع العميل أن يختار مفتاحه بترويسة يرسلها. لا يُسجَّل في سجلات الخادم، ويُستعمل مفتاح حدّ
 * (في الذاكرة، أو بصمةً بمفتاح سري في `rate_limit_counters`)، وفي سطر تدقيق الدخول؛ ويُحفظ مع الطلب في `order_tracking` فقط إن وافق الزائر على الإعلانات (ADMIN_A5_TRACKING §5.2).
 */
export function clientIp(forwardedFor: string | null): string {
  const last = forwardedFor?.split(",").pop()?.trim() ?? "";
  if (last === "" || last.length > MAX_IP_LENGTH || !IP_SHAPE.test(last)) {
    return UNKNOWN_CLIENT_IP;
  }
  return last.toLowerCase();
}

const IPV6_GROUPS = 8;
/** شبكة المشترك الواحد في IPv6 ‏/64: أول أربع مجموعات. */
const IPV6_NETWORK_GROUPS = 4;
const MAPPED_IPV4 = /^::ffff:(?<ipv4>\d{1,3}(?:\.\d{1,3}){3})$/;

/** مجموعات IPv6 الثماني بلا أصفار بادئة، أو null لما ليس عنوان IPv6 كاملًا. */
function ipv6Groups(ip: string): readonly string[] | null {
  const halves = ip.split("::");
  if (halves.length > 2) {
    return null;
  }
  const [head = [], tail = []] = halves.map((half) => (half === "" ? [] : half.split(":")));
  const missing = IPV6_GROUPS - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) {
    return null;
  }
  const groups = [...head, ...Array.from({ length: missing }, () => "0"), ...tail];
  return groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))
    ? groups.map((group) => group.replace(/^0+(?=.)/, ""))
    : null;
}

/**
 * صاحب حد «لكل عنوان»: عنوان IPv4 كما هو، وIPv6 بشبكته ‎/64‎، لأن المشترك الواحد يملك كل عناوينها
 * فيبدّل بينها بلا كلفة. ما لا يُفهم يُستعمل كما هو.
 */
export function addressSubject(ip: string): string {
  const mapped = MAPPED_IPV4.exec(ip)?.groups?.ipv4;
  if (mapped !== undefined) {
    return mapped;
  }
  const network = (ip.includes(":") ? ipv6Groups(ip) : null)?.slice(0, IPV6_NETWORK_GROUPS);
  // نطاق الأصفار (‎::1‎ وIPv4 المضمَّن ست عشريًا) ليس شبكة مشترك: لا يُجمع في حد واحد
  const isSubscriberNetwork = network?.some((group) => group !== "0") === true;
  return isSubscriberNetwork ? `${network.join(":")}::/64` : ip;
}
