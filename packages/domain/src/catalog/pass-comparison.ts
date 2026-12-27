import { money, subtractMoney, type Money } from "../money";
import { divideRounded } from "../rounding";
import { sharedBenefits, type MembershipPass } from "./membership-plan";

const MINOR_PER_RIYAL = 100;

/** قيمة تذكرة أطول مقابل شراء تذكرة يوم لكل يوم من أيامها، بالأسعار المحصَّلة الآن. */
export interface PassComparison {
  /** عدد تذاكر اليوم التي تعادلها: أيام التذكرة نفسها. */
  readonly days: number;
  /** سعر تذكرة اليوم × الأيام − سعر هذه التذكرة. موجب دائمًا. */
  readonly saving: Money;
  /** نصيب اليوم من السعر، وإن لم يقسم بلا باقٍ فمقرَّب لأقرب ريال. للعرض وحده. */
  readonly perDay: Money;
  /** هل قَسَم السعر على الأيام بلا تقريب؟ وإلا كُتب «نحو». */
  readonly perDayExact: boolean;
}

/**
 * ما توفّره التذكرة عن تذاكر يومية لعدد أيامها نفسه، بالهللة. تُرجع undefined (فلا يظهر سطر) حين لا تذكرة
 * يوم معروضة، أو تختلف المزايا (فالفرق ليس في المدة وحدها، كالمقارنة الشهرية بين الاشتراكات)، أو لا توفير
 * موجبًا. تذكرتا يوم: المرجع أرخصهما، فلا يُبالغ في التوفير.
 */
export function passComparison(
  pass: MembershipPass,
  passes: readonly MembershipPass[],
): PassComparison | undefined {
  const { paidDays, price } = pass;
  if (paidDays <= 1) {
    return undefined;
  }
  const cheapest = passes
    .filter((other) => other.paidDays === 1 && sharedBenefits([pass, other]) !== undefined)
    .reduce<
      Money | undefined
    >((best, { price: other }) => (best === undefined || other.amountMinor < best.amountMinor ? other : best), undefined);
  if (cheapest === undefined) {
    return undefined;
  }
  const saving = subtractMoney(money(cheapest.amountMinor * paidDays, cheapest.currency), price);
  if (saving.amountMinor <= 0) {
    return undefined;
  }
  const perDayExact = price.amountMinor % paidDays === 0;
  const wholeRiyals =
    divideRounded(price.amountMinor, paidDays * MINOR_PER_RIYAL) * MINOR_PER_RIYAL;
  return {
    days: paidDays,
    saving,
    perDay: money(perDayExact ? price.amountMinor / paidDays : wholeRiyals, price.currency),
    perDayExact,
  };
}

/**
 * التذكرة الأرخص لليوم بين ما له توفير حقيقي (تُبرز وحدها)، أو undefined. المقارنة بالضرب التبادلي الصحيح
 * قبل أي تقريب، وعند التساوي الأقصر مدة.
 */
export function bestValuePass(passes: readonly MembershipPass[]): MembershipPass | undefined {
  return passes
    .filter((pass) => passComparison(pass, passes) !== undefined)
    .reduce<MembershipPass | undefined>((best, pass) => {
      if (best === undefined) {
        return pass;
      }
      const difference =
        pass.price.amountMinor * best.paidDays - best.price.amountMinor * pass.paidDays;
      const better = difference === 0 ? pass.paidDays < best.paidDays : difference < 0;
      return better ? pass : best;
    }, undefined);
}
