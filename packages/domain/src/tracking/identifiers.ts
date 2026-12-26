/**
 * تطبيع المعرّفات قبل التجزئة وصيغ كوكيات المنصات (ADMIN_A5_TRACKING §4.4). الجوال يصل هنا بصيغة
 * E.164 من `parseSaudiMobile`؛ كل منصة تطلب صيغتها.
 */
const E164 = /^\+[1-9]\d{7,14}$/;

/** ميتا وسناب: أرقام فقط بمفتاح الدولة، بلا `+` ولا صفر بادئ. */
export function phoneDigitsForHash(e164: string): string | null {
  return E164.test(e164) ? e164.slice(1) : null;
}

/** Google Ads وTikTok: E.164 كما هو بـ`+`. */
export function phoneE164ForHash(e164: string): string | null {
  return E164.test(e164) ? e164 : null;
}

/** `_ga` بصيغة ‎GA1.1.<رقم>.<ثواني>‎: معرّف العميل هو الجزآن الأخيران (Measurement Protocol). */
const GA_COOKIE = /^GA\d\.\d\.(\d{1,20}\.\d{1,20})$/;

export function gaClientId(cookie: string | undefined): string | null {
  return GA_COOKIE.exec(cookie ?? "")?.[1] ?? null;
}

/** كوكي جلسة GA4 اسمه ‎_ga_<معرّف القياس بلا G->‎؛ null لمعرّف خارج نمطه (`ids.ts`). */
const GA_MEASUREMENT_ID = /^G-([A-Z0-9]{4,16})$/;

export function gaSessionCookieName(measurementId: string | undefined): string | null {
  const suffix = GA_MEASUREMENT_ID.exec(measurementId ?? "")?.[1];
  return suffix === undefined ? null : `_ga_${suffix}`;
}

/**
 * رقم الجلسة من كوكي ‎_ga_<…>‎ (القرار 172)، بصيغتيه: ‎GS1.1.<الجلسة>.<حقول رقمية>‎ القديمة،
 * و‎GS2.1.s<الجلسة>$o…$g…‎ الحالية. الرقم وقت بدء الجلسة بالثواني (عشرة أرقام)، يُنقل كما كتبه الوسم ولا
 * يُختلق؛ ما خالف الصيغتين null فلا يُحفظ ولا يُرسل. بقية حقول GS2 محارف ASCII مرئية بلا `$` وبحد طول.
 */
const GA_SESSION_V1 = /^GS1\.\d\.(\d{10})(?:\.\d{1,20}){0,10}$/;
const GA_SESSION_V2 = /^GS2\.\d\.s(\d{10})(?:\$[\x21-\x23\x25-\x7E]{1,128}){0,16}$/;

export function gaSessionId(cookie: string | undefined): string | null {
  const value = cookie ?? "";
  return GA_SESSION_V1.exec(value)?.[1] ?? GA_SESSION_V2.exec(value)?.[1] ?? null;
}

const MS_PER_SECOND = 1000;
/** مهلة Google: الطلب خلال 24 ساعة من بدء الجلسة، وإلا لا ترث الجلسة الحدث (Measurement Protocol). */
export const GA_SESSION_WINDOW_MS = 86_400_000;

/**
 * رقم الجلسة الصالح للإرسال الآن، أو null فيُحذف المعامل: الفرق بين بدء الجلسة ووقت الإرسال ضمن 24
 * ساعة. الرقم بساعة المتصفح، فيُقبل انحرافها في الاتجاهين بالحد نفسه.
 */
export function gaSessionIdForSend(sessionId: string | null, sendAt: Date): string | null {
  if (sessionId === null) {
    return null;
  }
  const age = sendAt.getTime() - Number(sessionId) * MS_PER_SECOND;
  return Math.abs(age) <= GA_SESSION_WINDOW_MS ? sessionId : null;
}

/** صيغة `_fbc` و`_fbp`: ‎fb.<فهرس النطاق>.<ملي ثانية>.<قيمة>‎. */
const FB_COOKIE = /^fb\.\d\.\d{10,14}\.[A-Za-z0-9_.-]{1,512}$/;

export function metaCookie(value: string | undefined): string | null {
  return value !== undefined && FB_COOKIE.test(value) ? value : null;
}

/** `fbc` من `fbclid` حين لا كوكي: فهرس النطاق 1 (النطاق الأساسي) ووقت أول رؤية بالملي ثانية. */
export function fbcFromClickId(fbclid: string, firstSeenMs: number): string {
  return `fb.1.${String(firstSeenMs)}.${fbclid}`;
}

/** كوكيات سناب وتيك توك (`_scid`، `_ttp`): نص قصير بمحارف آمنة، وإلا لا يُرسل. */
const VENDOR_COOKIE = /^[A-Za-z0-9_.:-]{8,200}$/;

export function vendorCookie(value: string | undefined): string | null {
  return value !== undefined && VENDOR_COOKIE.test(value) ? value : null;
}

/**
 * كوكي `__oppref` الذي يكتبه بكسل OpenAI (مراجعة القرار 93): `oppref` «opaque» تمرّره الوثيقة «without
 * modification»، فلا نمط محارف له؛ الحد طول 512 وبلا محارف تحكم، وما خالف لا يُحفظ.
 */
const OPPREF_COOKIE = /^[^\p{Cc}]{1,512}$/u;

export function opprefCookie(value: string | undefined): string | null {
  return value !== undefined && OPPREF_COOKIE.test(value) ? value : null;
}
