/** حفظ باقة الخدمة على نسخة تسعير (القرار 173). للإدراج فقط: تغيير الباقة = نسخة تسعير جديدة بباقتها. */
import {
  DomainError,
  checkServiceOffer,
  err,
  freeSessionsOf,
  ok,
  type Result,
  type ServiceOfferTerms,
} from "@masar/domain";
import type { Tx } from "../commerce/transaction";

/**
 * يُستدعى في معاملة إنشاء النسخة. المحفّز يرفض نسخة منتجها ليس خدمة، وكل تعديل أو حذف بعدها.
 * لا سعر هنا: السعر في النسخة، ولا تُكتب باقة ولا سعر إلا بما يدخله المالك.
 */
export async function attachServiceOffer(
  tx: Tx,
  versionId: string,
  terms: ServiceOfferTerms,
): Promise<Result<true, DomainError>> {
  const checked = checkServiceOffer(terms);
  if (!checked.ok) {
    return checked;
  }
  const version = await tx.productVersion.findUnique({
    where: { id: versionId },
    select: { product: { select: { kind: true } }, serviceOffer: { select: { versionId: true } } },
  });
  if (version?.product.kind !== "service") {
    return err(new DomainError("conflict", "service_offer.product_not_service"));
  }
  if (version.serviceOffer !== null) {
    return err(new DomainError("conflict", "service_offer.already_set"));
  }
  const { package: pkg } = checked.value;
  await tx.serviceOffer.create({
    data: {
      versionId,
      category: checked.value.category,
      sessions: pkg.kind === "sessions" ? pkg.sessions : null,
      freeSessions: freeSessionsOf(pkg),
      daysPerWeek: pkg.kind === "period" ? pkg.daysPerWeek : null,
      validityDays: checked.value.validityDays,
      sessionMinutes: checked.value.sessionMinutes,
      private: checked.value.private,
    },
  });
  return ok(true);
}
