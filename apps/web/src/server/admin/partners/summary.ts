import type { AdminPartnerRow } from "@masar/db";
import { money, type Money } from "@masar/domain";

export interface PartnersSummary {
  readonly partners: number;
  readonly activePartners: number;
  readonly offers: number;
  readonly activeOffers: number;
  /** رموز لم يأخذها عضو بعد، في العروض ذات المخزون. */
  readonly availableCodes: number;
  readonly redeemed: number;
  /** مجموع ما أبلغ به الشركاء من مبيعات مؤكدة. */
  readonly sales: Money;
}

/** أرقام رأس صفحة الشركاء من الصفوف نفسها التي تعرضها الصفحة، فلا يختلف الرأس عن القائمة. */
export function summarizePartners(rows: readonly AdminPartnerRow[]): PartnersSummary {
  const offers = rows.flatMap((partner) => partner.offers);
  const sum = (pick: (offer: (typeof offers)[number]) => number): number =>
    offers.reduce((total, offer) => total + pick(offer), 0);
  return {
    partners: rows.length,
    activePartners: rows.filter((partner) => partner.active).length,
    offers: offers.length,
    activeOffers: offers.filter((offer) => offer.active).length,
    availableCodes: sum((offer) => offer.availableCodesCount),
    redeemed: sum((offer) => offer.redeemedCount),
    sales: money(sum((offer) => offer.gmvMinor)),
  };
}
