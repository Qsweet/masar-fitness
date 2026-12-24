import "server-only";
import { headers } from "next/headers";
import {
  brandHosts,
  holdsClubSessions,
  holdsYallaSessions,
  requestBrand,
  type BrandHosts,
} from "@/config/brand-hosts";
import { getEnv } from "./env";

const WRONG_HOST = "session.wrong_brand_host";

/**
 * المصدر الوحيد لأصل أي رابط مطلق (القرار 144): النادي `clubOrigin`، ويلا ستارت `yallaOrigin`، وعودة بوابة
 * الدفع `journeyOrigin`. كلها من الإعداد المتحقَّق منه عند الإقلاع. `X-Forwarded-Host` لا يُقرأ، و`Host`
 * يختار بين الأصلين المضبوطين ولا يدخل الرابط.
 */
function hosts(): BrandHosts {
  const { SITE_URL, YALLA_START_DOMAIN } = getEnv();
  return brandHosts(SITE_URL, YALLA_START_DOMAIN);
}

async function currentBrand() {
  return requestBrand(hosts(), (await headers()).get("host"));
}

export function clubOrigin(): string {
  return hosts().clubOrigin;
}

/** أصل يلا ستارت المعتمد: الرسائل (رابط الدخول والإيصال) والبيانات المنظَّمة والخرائط. */
export function yallaOrigin(): string {
  return hosts().yallaOrigin;
}

/** هل ليلا ستارت مضيف مستقل عن النادي؟ */
export function hasYallaHost(): boolean {
  return hosts().yallaHost !== null;
}

/** صفحة يلا ستارت الأولى: جذر مضيفها المستقل، أو ‎/online‎ على مضيف النادي. */
export function yallaHomeUrl(): string {
  return hasYallaHost() ? `${yallaOrigin()}/` : `${yallaOrigin()}/online`;
}

/**
 * أصل عودة العميل من بوابة الدفع: المضيف الذي كُتبت عليه كوكي الشراء، أي مضيف الطلب نفسه حين يكون أحد
 * المضبوطين، فصفحة الحالة تقرؤها. أي مضيف آخر ⇒ أصل يلا ستارت المعتمد.
 */
export async function journeyOrigin(): Promise<string> {
  return (await currentBrand()) === "club" ? clubOrigin() : yallaOrigin();
}

export async function isYallaRequest(): Promise<boolean> {
  const brand = await currentBrand();
  return brand === "yalla" || (brand === "yalla-alias" && hasYallaHost());
}

/** هل تُقبل جلسة الموظف والعضو والشريك على مضيف هذا الطلب؟ كوكي أُرسلت يدويًا إلى مضيف آخر تُهمل. */
export async function onClubHost(): Promise<boolean> {
  return holdsClubSessions(hosts(), await currentBrand());
}

/** هل تُقبل جلسة يلا ستارت على مضيف هذا الطلب؟ */
export async function onYallaHost(): Promise<boolean> {
  return holdsYallaSessions(hosts(), await currentBrand());
}

/**
 * حارس كتابة كوكي النادي (الموظف، العضو ومحفظته، الشريك): على مضيف النادي وحده. الوسيط يحجب صفحاتها على
 * غيره، وهذا سدّ ثانٍ لأن إجراء الخادم يُستدعى من أي صفحة على المضيف.
 */
export async function assertClubHost(): Promise<void> {
  if (!(await onClubHost())) throw new Error(WRONG_HOST);
}

export async function assertYallaHost(): Promise<void> {
  if (!(await onYallaHost())) throw new Error(WRONG_HOST);
}
