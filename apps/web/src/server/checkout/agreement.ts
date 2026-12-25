import "server-only";
import {
  DomainError,
  err,
  legalTextVersion,
  ok,
  type PurchaseAgreement,
  type Result,
  type SettingValues,
} from "@masar/domain";
import { LEGAL_ROUTES, ROUTES } from "@/config/routes";
import { isLegalPageLive } from "@/content/site/legal-live";
import { localizedPath, type Locale } from "@/i18n/locales";
import { sha256Hex } from "../content/registry";
import { getSiteContent } from "../content/site-content";

type LegalSettings = Pick<SettingValues, "legal.terms" | "legal.returns">;

export interface AgreementLinks {
  readonly terms: string;
  readonly returns: string;
  readonly privacy: string;
}

/**
 * روابط ما يوافق عليه المشتري، أو null ما دامت الشروط أو سياسة الاسترجاع غير منشورة: لا يُطلب من أحد
 * الموافقة على صفحة ترد 404. يظهر المربع ويصير إلزاميًا بنشر الصفحتين من اللوحة، بلا نشر كود (القرار 156).
 */
export function agreementLinks(settings: LegalSettings, locale: Locale): AgreementLinks | null {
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

/** المطلوب الآن وما يُحفظ مع الطلب إن قُبل، من قراءة واحدة: الروابط والنسختان من المحتوى نفسه. */
export interface AgreementTerms {
  readonly links: AgreementLinks;
  readonly versions: PurchaseAgreement;
}

/** null ما دامت الموافقة غير مطلوبة: لا نسخة تُحفظ لصفحة غير منشورة. */
export function agreementTerms(settings: LegalSettings, locale: Locale): AgreementTerms | null {
  const links = agreementLinks(settings, locale);
  if (links === null) {
    return null;
  }
  return {
    links,
    versions: {
      termsVersion: legalTextVersion(settings["legal.terms"], sha256Hex),
      returnsVersion: legalTextVersion(settings["legal.returns"], sha256Hex),
    },
  };
}

export async function currentAgreementTerms(locale: Locale): Promise<AgreementTerms | null> {
  return agreementTerms((await getSiteContent(locale)).settings, locale);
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
