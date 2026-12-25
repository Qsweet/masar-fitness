import { ADMIN_ROUTES } from "./admin";

/** مسارات «شركاء المتجر» تحت القائمة، وحدّ الرفع. منفصلة ليبقى `admin.ts` ضمن حد طول الملف. */
export const PARTNER_ROUTES = {
  create: `${ADMIN_ROUTES.partners}/new`,
  offerCreate: `${ADMIN_ROUTES.partners}/offers/new`,
  codes: `${ADMIN_ROUTES.partners}/codes`,
  export: `${ADMIN_ROUTES.partners}/export`,
} as const;

/** أقصى عدد رموز خصم تُضاف إلى عرض شريك في المرة الواحدة. */
export const MAX_PARTNER_CODES_BATCH = 5_000;

/** نموذج عرض جديد لشريك بعينه. */
export function partnerOfferNewPath(partnerId: string): string {
  return `${PARTNER_ROUTES.offerCreate}?partner=${partnerId}`;
}

/** رفع رموز لعرض بعينه. */
export function partnerCodesPath(offerId: string): string {
  return `${PARTNER_ROUTES.codes}?offer=${offerId}`;
}
