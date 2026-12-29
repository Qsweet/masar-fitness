import "server-only";
import { recordOrderTracking, type OrderTrackingInput } from "@masar/db";
import {
  ATTRIBUTION_COOKIE,
  CLICK_ID_PARAMS,
  type Touch,
  CONSENT_COOKIE,
  decodeAttribution,
  gaClientId,
  gaSessionCookieName,
  gaSessionId,
  metaCookie,
  opprefCookie,
  effectiveConsent,
  vendorCookie,
} from "@masar/domain";
import { cookies, headers } from "next/headers";
import { getDb } from "../db";
import { clientIp, UNKNOWN_CLIENT_IP } from "../http/client-ip";
import { logger } from "../logger";
import { clubOrigin } from "../public-origin";
import { siteTracking } from "./site-config";

const MS_PER_SECOND = 1000;
const MAX_USER_AGENT = 512;

type Read = (name: string) => string | undefined;

export function consentOf(read: Read): OrderTrackingInput["consent"] {
  const consent = effectiveConsent(read(CONSENT_COOKIE));
  if (consent === null) {
    return { analytics: false, ads: false, version: null, at: null };
  }
  const { analytics, ads, version } = consent;
  // لم يختر بنفسه (القرار 216): تُختم الفئتان بلا نسخة ولا وقت، فلا يُقرأ السطر كأنه موافقة صريحة
  if (consent.at === 0) {
    return { analytics, ads, version: null, at: null };
  }
  return { analytics, ads, version, at: new Date(consent.at * MS_PER_SECOND) };
}

/** معرّفات الإعلانات وعنوان الزائر ووكيله: بموافقة الإعلانات وحدها. */
function adIdentifiers(read: Read, requestHeaders: Headers) {
  const ip = clientIp(requestHeaders.get("x-forwarded-for"));
  return {
    fbp: metaCookie(read("_fbp")),
    fbc: metaCookie(read("_fbc")),
    scid: vendorCookie(read("_scid")),
    ttp: vendorCookie(read("_ttp")),
    // مرجع متصفح OpenAI من كوكي البكسل، بموافقة الإعلانات (Conversions API: «user.obref»)
    obref: vendorCookie(read("__obref")),
    // كوكي `oppref` الذي يكتبه البكسل نفسه: بديل حين يخالف رابط الهبوط نمط معرّفات النقر (L1)
    oppref: opprefCookie(read("__oppref")),
    clientIp: ip === UNKNOWN_CLIENT_IP ? null : ip,
    userAgent: requestHeaders.get("user-agent")?.slice(0, MAX_USER_AGENT) ?? null,
  };
}

/** سُحبت موافقة الإعلانات بعد حفظ معرّف نقر: لا يُختم مع الطلب، والحملة تبقى. */
export function touchFor(touch: Touch | undefined, ads: boolean): Touch | null {
  if (touch === undefined) {
    return null;
  }
  if (ads) {
    return touch;
  }
  const values = Object.fromEntries(
    Object.entries(touch.values).filter(
      ([key]) => !(CLICK_ID_PARAMS as readonly string[]).includes(key),
    ),
  );
  return Object.keys(values).length === 0 ? null : { ...touch, values };
}

const NO_AD_IDENTIFIERS = {
  fbp: null,
  fbc: null,
  scid: null,
  ttp: null,
  obref: null,
  oppref: null,
  clientIp: null,
  userAgent: null,
};

/** معرّفات الإعلانات وحدها بموافقتها لحظة الطلب، وإلا كلها null. */
export function adIdentifiersFor(ads: boolean, read: Read, requestHeaders: Headers) {
  return ads ? adIdentifiers(read, requestHeaders) : NO_AD_IDENTIFIERS;
}

const NO_ANALYTICS_IDENTIFIERS = { gaClientId: null, gaSessionId: null };

/**
 * معرّفا GA4 بموافقة التحليلات وحدها لحظة الطلب، وإلا null: العميل من `_ga`، والجلسة من كوكي الوسم
 * ‎_ga_<معرّف القياس المفعّل>‎ (القرار 172). بلا معرّف قياس مفعّل لا يُعرف اسم الكوكي، فلا جلسة.
 */
export function analyticsIdentifiersFor(
  analytics: boolean,
  read: Read,
  measurementId: string | undefined,
) {
  if (!analytics) {
    return NO_ANALYTICS_IDENTIFIERS;
  }
  const sessionCookie = gaSessionCookieName(measurementId);
  return {
    gaClientId: gaClientId(read("_ga")),
    gaSessionId: sessionCookie === null ? null : gaSessionId(read(sessionCookie)),
  };
}

/**
 * معرّف قياس GA4 المفعّل في الموقع، وهو ما يحمّله الوسم في المتصفح (`site-config`). لا يُقرأ بلا موافقة
 * التحليلات، وتعذّر قراءته يُسقط رقم الجلسة وحده لا الختم كله.
 */
async function activeMeasurementId(analytics: boolean): Promise<string | undefined> {
  if (!analytics) {
    return undefined;
  }
  try {
    const { providers } = await siteTracking();
    return providers.find((item) => item.provider === "ga4")?.config.measurementId;
  } catch (error) {
    logger.error("tracking.measurement_id_unreadable", { error });
    return undefined;
  }
}

/**
 * يختم الموافقة والإسناد ومعرّفات المتصفح على الطلب بعد إنشائه (ADMIN_A5_TRACKING §5.2). المعرّفات
 * لا تُحفظ إلا بموافقة فئتها لحظة الطلب: `_ga` وكوكي جلسة GA4 للتحليلات، والبقية والعنوان والوكيل
 * للإعلانات. فشل الختم يُسجَّل ولا يُسقط الطلب: بلا سطر لا يُرسل للطلب أي تحويل (الاتجاه الآمن).
 */
export async function stampOrderTracking(
  orderId: string,
  pagePath: string,
  origin?: string,
): Promise<void> {
  try {
    const [jar, requestHeaders] = await Promise.all([cookies(), headers()]);
    const read: Read = (name) => jar.get(name)?.value;
    const consent = consentOf(read);
    const attribution = decodeAttribution(read(ATTRIBUTION_COOKIE));
    const measurementId = await activeMeasurementId(consent.analytics);
    await recordOrderTracking(getDb(), {
      orderId,
      consent,
      firstTouch: touchFor(attribution?.first, consent.ads),
      lastTouch: touchFor(attribution?.last, consent.ads),
      ...analyticsIdentifiersFor(consent.analytics, read, measurementId),
      ...adIdentifiersFor(consent.ads, read, requestHeaders),
      pageUrl: `${origin ?? clubOrigin()}${pagePath}`,
      now: new Date(),
    });
  } catch (error) {
    logger.error("tracking.order_stamp_failed", { error });
  }
}
