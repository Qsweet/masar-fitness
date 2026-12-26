/**
 * مدد حساب يلا ستارت المتتابعة (القرار 180). الحساب اشتراك أول، ومعه كل طلب تجديد رُبط به. كل طلب يضيف مدته
 * كاملة بعد ما قبله، والمنتهي تبدأ مدته من لحظة الدفع. الاسترداد الكلي يحذف من مدة طلبه ما لم يُستهلك وحده،
 * فتتقدم المدد التي بعده ولا تنقص.
 */
import {
  closeDigitalFreeze,
  effectiveDigitalExpiry,
  type DigitalFreezeFacts,
} from "./enrollment-freeze";

/** ما أسقطه استرداد كلي من مدة الطلب، ولحظته. */
export interface DigitalPeriodCut {
  readonly at: Date;
  readonly removedMs: number;
}

/** طلب واحد من طلبات الحساب بمدته المدفوعة. */
export interface DigitalPeriod {
  readonly orderId: string;
  readonly grantedAt: Date;
  /** المدة المشتراة وحدها، بلا رصيد تجميد. */
  readonly accessMs: number;
  readonly freeze: DigitalFreezeFacts | null;
  readonly refund: DigitalPeriodCut | null;
}

/** حدث يغيّر النهاية. `floor`: المنح لا يبدأ قبل لحظته، فمن انتهت مدته تبدأ مدته الجديدة من الدفع. */
interface EndEvent {
  readonly at: number;
  readonly addMs: number;
  readonly floor: boolean;
}

function byGrant(left: DigitalPeriod, right: DigitalPeriod): number {
  return (
    left.grantedAt.getTime() - right.grantedAt.getTime() ||
    left.orderId.localeCompare(right.orderId, "en")
  );
}

function creditMs(freeze: DigitalFreezeFacts | null, now: Date): number {
  return freeze === null ? 0 : closeDigitalFreeze(freeze, freeze.endedAt ?? now).creditedMs;
}

function periodEvents(period: DigitalPeriod, now: Date): EndEvent[] {
  const { grantedAt, accessMs, freeze, refund } = period;
  const events: EndEvent[] = [{ at: grantedAt.getTime(), addMs: accessMs, floor: true }];
  if (freeze !== null) {
    events.push({ at: freeze.startedAt.getTime(), addMs: creditMs(freeze, now), floor: false });
  }
  if (refund !== null) {
    events.push({ at: refund.at.getTime(), addMs: -refund.removedMs, floor: false });
  }
  return events;
}

/**
 * النهاية المخزَّنة لحساب فيه هذه الطلبات، كأن كل طلب رُبط به لحظة دفعه: الربط المتأخر يعطي النهاية نفسها. رصيد
 * التجميد المفتوح محسوب عند ترتيب المدد وغير مشمول في الناتج، فهو لا يُخزَّن حتى يُغلق. null لقائمة فارغة.
 */
export function digitalAccountEnd(periods: readonly DigitalPeriod[], now: Date): Date | null {
  if (periods.length === 0) return null;
  const events = [...periods]
    .sort(byGrant)
    .flatMap((period) => periodEvents(period, now))
    .sort((left, right) => left.at - right.at);
  let end = Number.NEGATIVE_INFINITY;
  for (const { at, addMs, floor } of events) {
    end = (floor ? Math.max(end, at) : end) + addMs;
  }
  const open = periods.filter(({ freeze }) => freeze?.endedAt === null);
  return new Date(open.reduce((total, { freeze }) => total - creditMs(freeze, now), end));
}

/** الباقي من وصول الحساب بالمللي ثانية. أثناء التجميد لا ينقص. */
export function remainingDigitalMs(
  account: { readonly expiresAt: Date; readonly freeze: DigitalFreezeFacts | null },
  now: Date,
): number {
  const end = effectiveDigitalExpiry(account.expiresAt, account.freeze, now);
  return Math.max(0, end.getTime() - now.getTime());
}

/** أطول ما قد يبقى من مدة الطلب. المستردة سقط باقيها كله. */
function periodLengthMs({ accessMs, freeze, refund }: DigitalPeriod, now: Date): number {
  return refund === null ? accessMs + creditMs(freeze, now) : 0;
}

/**
 * المدة الجارية، وهي التي يعرض الحساب برنامجها: يُحسب من النهاية إلى الخلف، فما بقي بعد كل المدد اللاحقة هو
 * باقي المدة الجارية. null لحساب بلا مدة قائمة.
 */
export function currentDigitalPeriod(
  periods: readonly DigitalPeriod[],
  remainingMs: number,
  now: Date,
): DigitalPeriod | null {
  const standing = periods.filter(({ refund }) => refund === null).sort(byGrant);
  let later = 0;
  for (const period of [...standing].reverse()) {
    later += periodLengthMs(period, now);
    if (remainingMs <= later) return period;
  }
  return standing[0] ?? null;
}

/** مجموع المدد بعد مدة الطلب: نهاية مدته تسبق نهاية الحساب بها. */
export function laterDigitalMs(
  periods: readonly DigitalPeriod[],
  orderId: string,
  now: Date,
): number {
  const ordered = [...periods].sort(byGrant);
  const index = ordered.findIndex((period) => period.orderId === orderId);
  return ordered.slice(index + 1).reduce((total, period) => total + periodLengthMs(period, now), 0);
}

/** ما يسقط من مدة الطلب باسترداده كاملًا الآن: غير المستهلك منها وحده، ولا شيء من مدد الطلبات بعده. */
export function unusedDigitalMs(
  periods: readonly DigitalPeriod[],
  orderId: string,
  remainingMs: number,
  now: Date,
): number {
  const own = periods.find((period) => period.orderId === orderId);
  if (own === undefined) return 0;
  const untilOwnEnd = remainingMs - laterDigitalMs(periods, orderId, now);
  return Math.max(0, Math.min(periodLengthMs(own, now), untilOwnEnd));
}

/** النهاية الفعلية للحساب لو دُفع تجديد بهذه المدة الآن: تُعرض قبل الدفع، والدفع يكتبها بالحساب نفسه. */
export function renewedDigitalEnd(
  account: {
    readonly periods: readonly DigitalPeriod[];
    readonly freeze: DigitalFreezeFacts | null;
  },
  accessMs: number,
  now: Date,
): Date {
  const added = { orderId: "", grantedAt: now, accessMs, freeze: null, refund: null };
  const end = digitalAccountEnd([...account.periods, added], now) ?? now;
  return effectiveDigitalExpiry(end, account.freeze, now);
}
