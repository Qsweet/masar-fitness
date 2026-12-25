const HALALA_PER_SAR = 100;
const DECIMAL_PLACES = 2;

/** المبلغ بالريال في نص رسالة للعميل، من الهللة: بلا كسر حين يكون صحيحًا (1499)، وبكسرين وإلا (1499.50). */
export function sarAmountText(totalMinor: number): string {
  return (totalMinor / HALALA_PER_SAR).toFixed(DECIMAL_PLACES).replace(/\.00$/, "");
}
