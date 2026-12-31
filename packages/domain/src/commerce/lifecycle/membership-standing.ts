/**
 * الحالة الفعلية لاشتراك العميل اليوم. دالة واحدة تقرؤها كل الواجهات ويكتب بها عامل التفعيل، فحق
 * العميل لا يتوقف على مهمة مجدولة (القرار 143). «اليوم» تاريخ تقويمي بتوقيت النادي (`plainDateInZone`).
 */
import { isLiveMembership, membershipPeriod, type MembershipStartRule } from "./membership-period";
import {
  TERMINAL_MEMBERSHIP_STATUSES,
  effectiveMembershipStatus,
  type MembershipStatus,
} from "./membership-state";
import { comparePlainDates, type PlainDate } from "./plain-date";

/** ما يلزم من صف الاشتراك وطلبه لحساب حالته. */
export interface MembershipRecord {
  readonly id: string;
  readonly status: MembershipStatus;
  readonly startRule: MembershipStartRule;
  readonly orderPaidAt: Date;
  /** يوم الدفع بتوقيت النادي. */
  readonly paidOn: PlainDate;
  readonly paidMonths: number;
  readonly bonusMonths: number;
  /** أيام التذكرة المدفوعة؛ صفر لباقات الأشهر (القرار 174). */
  readonly paidDays: number;
  readonly startsOn: PlainDate | null;
  readonly endsOn: PlainDate | null;
  /** أغلقه تجديد حل محله (حدّ غير مشمول)، ومعرّف ذلك التجديد. فارغان معًا أو مكتوبان معًا. */
  readonly closedOn: PlainDate | null;
  readonly replacedById: string | null;
  /** استُرد مال طلبه كاملًا. */
  readonly orderRefunded: boolean;
  /** على طلبه حادثة `provider_reversed` لم تُحل. */
  readonly reversalOpen: boolean;
  /** مقسَّط لم يُسدد كله (القرار 220): أيامه لا تُنقل إلى تجديد قبل دفعها. */
  readonly balanceDue: boolean;
}

/**
 * ما يمنع كتابة تفعيل المجدول: أول زيارة لم تُسجَّل، أو دوره لم يحن، أو سابق مجمَّد، أو مال معكوس
 * لم يُراجَع (عليه أو على ما يسبقه)، أو طلب مسترد.
 */
export type MembershipHold = "first_visit" | "queue" | "frozen" | "reversal" | "refunded";

export interface MembershipStanding {
  readonly status: MembershipStatus;
  /** للمستحق غير المكتوب: ما سيكتبه التفعيل لو جرى اليوم، ولا يثبت قبل كتابته. */
  readonly startsOn: PlainDate | null;
  readonly endsOn: PlainDate | null;
  /** مجدول حان بدؤه ولم يُكتب تفعيله بعد. */
  readonly activationDue: boolean;
  /** فارغ لغير المجدول، ولمستحق لا يمنع كتابته شيء. */
  readonly hold: MembershipHold | null;
}

/** ترتيب طابور المجدول: الأسبق دفعًا أولًا، والمعرّف يحسم التساوي. */
function isAhead(a: MembershipRecord, b: MembershipRecord): boolean {
  const gap = a.orderPaidAt.getTime() - b.orderPaidAt.getTime();
  return gap < 0 || (gap === 0 && a.id < b.id);
}

/**
 * هل ما زال أحد يحمل أيام من حل `id` محله؟ التجديد غير المسترد يحملها، والمسترد يحملها عنه من حل محله
 * هو. فإن استُردت السلسلة كلها عادت الأيام إلى صاحبها الأول.
 */
function daysCarriedBy(id: string, all: readonly MembershipRecord[]): boolean {
  const renewal = all.find((item) => item.id === id);
  // المسترد، ومن فُقد بتعثر تقسيطه (القرار 220): أيام من قبله دُفعت وحدها فتعود
  if (renewal === undefined || !(renewal.orderRefunded || renewal.status === "cancelled")) {
    return true;
  }
  return renewal.replacedById !== null && daysCarriedBy(renewal.replacedById, all);
}

/**
 * الحالة والنهاية المكتوبتان بعد حساب الاستبدال. من أُغلق بتجديد ثم استُرد التجديد يعود ساريًا حتى نهايته
 * الأصلية: أيامه دُفعت بدفعة أخرى لم تُسترد، فتعود بمزايا باقته هو. اشتقاق بلا كتابة، فالإعادة بلا أثر.
 */
function writtenState(record: MembershipRecord, all: readonly MembershipRecord[]) {
  const { status, endsOn, closedOn, replacedById } = record;
  if (closedOn === null || replacedById === null) {
    return { status, endsOn };
  }
  return daysCarriedBy(replacedById, all)
    ? { status, endsOn: closedOn }
    : { status: "active" as const, endsOn };
}

/** مجدول كُتبت تواريخه (لا كاتب له في الكود، والقاعدة تسمح به): تاريخه المكتوب هو الحكم. */
function datedStanding(
  record: MembershipRecord,
  startsOn: PlainDate,
  endsOn: PlainDate,
  today: PlainDate,
): MembershipStanding {
  const hold = record.reversalOpen ? "reversal" : null;
  if (comparePlainDates(today, startsOn) < 0) {
    return { status: "scheduled", startsOn, endsOn, activationDue: false, hold: hold ?? "queue" };
  }
  const status = effectiveMembershipStatus("active", endsOn, today);
  return { status, startsOn, endsOn, activationDue: true, hold };
}

/**
 * هل يؤخر `other` بدء `record`؟ الساري والمجمَّد يؤخران، والمجدول الأسبق دفعًا يأخذ دوره قبله ما لم
 * تنتهِ مدته (المعكوس له نهاية). المسترد لا يؤخر، ولا من ينتظر أول زيارة: مدته لم تبدأ فلا تتراكب مع شيء.
 */
function holdsBack(
  other: MembershipRecord,
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): boolean {
  if (other.id === record.id || other.orderRefunded) {
    return false;
  }
  if (other.status !== "scheduled") {
    return isLiveMembership(writtenState(other, all), today);
  }
  if (other.startsOn !== null && other.endsOn !== null) {
    const { status } = datedStanding(other, other.startsOn, other.endsOn, today);
    return status === "active" || (status === "scheduled" && isAhead(other, record));
  }
  return (
    other.startRule === "on_payment" &&
    isAhead(other, record) &&
    membershipStanding(other, all, today).status !== "expired"
  );
}

/** ما يمنع مجدولًا بلا تواريخ من السريان اليوم، أو null إن حان دوره. */
function waitingFor(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): MembershipHold | null {
  if (record.startRule === "on_first_visit") {
    return record.reversalOpen ? "reversal" : "first_visit";
  }
  const blockers = all.filter((other) => holdsBack(other, record, all, today));
  if (blockers.length === 0) {
    return null;
  }
  if (record.reversalOpen || blockers.some((other) => other.reversalOpen)) {
    return "reversal";
  }
  return blockers.some((other) => other.status === "frozen") ? "frozen" : "queue";
}

/** يوم حلول دور المجدول: نهاية آخر من سبقه دفعًا، أو يوم دفعه إن كان بعدها. لا يتحرك مع اليوم. */
function turnStart(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): PlainDate {
  return all
    .filter((other) => isAhead(other, record))
    .map((other) => membershipStanding(other, all, today))
    .flatMap(({ status, endsOn }) => (status === "expired" && endsOn !== null ? [endsOn] : []))
    .reduce((last, end) => (comparePlainDates(end, last) > 0 ? end : last), record.paidOn);
}

function scheduledStanding(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): MembershipStanding {
  const { startsOn, endsOn, paidMonths, bonusMonths, paidDays } = record;
  if (startsOn !== null && endsOn !== null) {
    return datedStanding(record, startsOn, endsOn, today);
  }
  const wait = waitingFor(record, all, today);
  if (wait !== null) {
    return { status: "scheduled", startsOn, endsOn, activationDue: false, hold: wait };
  }
  // المدة الكاملة من يوم التفعيل لمن ماله ثابت. والمعكوس لا يفعّله أحد، فمدة واحدة بتاريخ محدد ثم ينتهي
  const from = record.reversalOpen ? turnStart(record, all, today) : today;
  const period = membershipPeriod(from, paidMonths, bonusMonths, 0, paidDays);
  const status = effectiveMembershipStatus("active", period.endsOn, today);
  return { status, ...period, activationDue: true, hold: record.reversalOpen ? "reversal" : null };
}

/**
 * حالة اشتراك واحد اليوم. `all` كل اشتراكات العميل نفسه.
 *
 * التجديد يُفعَّل عند تسوية دفعه (`decideMembershipStart`)، فالمجدول بقاعدة `on_payment` بقية ما قبل
 * القرار 143 أو ما حُجز للمراجعة. يسري حين لا يبقى قبله حي: لا تراكب يأكل أيامًا مدفوعة، ولا يوم يُحرم
 * منه الدافع، ومدته كاملة من يوم كتابة تفعيله. ومن عُكس ماله ولم يُراجَع يُقرأ ساريًا مدة واحدة من
 * يوم حلول دوره، ولا يُكتب له تاريخ. والمسترد كاملًا لا حق له، ويعود ما أغلقه (`writtenState`). و`on_first_visit` لا يبدأ بالساعة.
 */
export function membershipStanding(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): MembershipStanding {
  const { startsOn } = record;
  const { status, endsOn } = writtenState(record, all);
  if (record.orderRefunded && !TERMINAL_MEMBERSHIP_STATUSES.includes(status)) {
    const hold = status === "scheduled" ? "refunded" : null;
    return { status: "cancelled", startsOn, endsOn, activationDue: false, hold };
  }
  if (status === "scheduled") {
    return scheduledStanding(record, all, today);
  }
  const shown = effectiveMembershipStatus(status, endsOn, today);
  return { status: shown, startsOn, endsOn, activationDue: false, hold: null };
}

export interface StandingEntry {
  readonly record: MembershipRecord;
  readonly standing: MembershipStanding;
}

/** كل اشتراكات العميل بحالتها اليوم، الأسبق دفعًا أولًا. */
export function membershipStandings(
  all: readonly MembershipRecord[],
  today: PlainDate,
): readonly StandingEntry[] {
  return all
    .toSorted((a, b) => (isAhead(a, b) ? -1 : 1))
    .map((record) => ({ record, standing: membershipStanding(record, all, today) }));
}

function endsLater(a: StandingEntry, b: StandingEntry): boolean {
  const [first, second] = [a.standing.endsOn, b.standing.endsOn];
  return first !== null && (second === null || comparePlainDates(first, second) > 0);
}

/**
 * اشتراك العميل اليوم: الساري (وأبعدها نهاية إن تراكبت بيانات قديمة)، ثم المجمَّد، ثم أول مجدول؛
 * وundefined إن لم يبقَ حي.
 */
export function currentMembership(
  all: readonly MembershipRecord[],
  today: PlainDate,
): StandingEntry | undefined {
  const entries = membershipStandings(all, today);
  const active = entries.filter((entry) => entry.standing.status === "active");
  if (active.length > 0) {
    return active.reduce((best, entry) => (endsLater(entry, best) ? entry : best));
  }
  return (["frozen", "scheduled"] as const)
    .map((status) => entries.find((entry) => entry.standing.status === status))
    .find((entry) => entry !== undefined);
}
