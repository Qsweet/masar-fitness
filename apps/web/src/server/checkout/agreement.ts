import "server-only";
import { DomainError, err, ok, type Result, type SettingValues } from "@masar/domain";
import { LEGAL_ROUTES, ROUTES } from "@/config/routes";
import { isLegalPageLive } from "@/content/site/legal-live";
import { localizedPath, type Locale } from "@/i18n/locales";
import { getSiteContent } from "../content/site-content";

export interface AgreementLinks {
  readonly terms: string;
  readonly returns: string;
  readonly privacy: string;
}

/**
 * روابط ما يوافق عليه المشتري، أو null ما دامت الشروط أو سياسة الاسترجاع غير منشورة: لا يُطلب من أحد
 * الموافقة على صفحة ترد 404. يظهر المربع ويصير إلزاميًا بنشر الصفحتين من اللوحة، بلا نشر كود (القرار 156).
 */
export function agreementLinks(
  settings: Pick<SettingValues, "legal.terms" | "legal.returns">,
  locale: Locale,
): AgreementLinks | null {
  if (!isLegalPageLive(settings["legal.terms"]) || !isLegalPageLive(settings["legal.returns"])) {
    return null;
  }
  return {
    terms: localizedPath(locale, LEGAL_ROUTES.terms),
    returns: localizedPath(locale, LEGAL_ROUTES.returns),
    privacy: localizedPath(locale, ROUTES.privacy),
  };
}

/** المطلوب الآن من المحتوى المنشور، لا مما عُرض: النشر قد يأتي والنموذج مفتوح. */
export async function currentAgreement(locale: Locale): Promise<AgreementLinks | null> {
  return agreementLinks((await getSiteContent(locale)).settings, locale);
}

/** الخادم هو الحكم: نموذج مرسل بلا موافقة مطلوبة يُرفض بخطأ على حقله. */
export function checkAgreement(
  accepted: boolean,
  links: AgreementLinks | null,
): Result<true, DomainError> {
  if (accepted || links === null) {
    return ok(true);
  }
  return err(new DomainError("validation", "checkout.agreement_required", { field: "agreement" }));
}
