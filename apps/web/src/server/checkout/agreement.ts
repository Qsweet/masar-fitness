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
import { getPublishedContent } from "../content/site-content";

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

/**
 * ما تلزم الموافقة عليه وما يُحفظ مع الطلب إن قُبل، من قراءة واحدة: الروابط والنسختان من المحتوى نفسه.
 * النسختان تُرسمان حقلين مخفيين في النموذج ليُعرف عند الإرسال أي نص رآه المشتري.
 */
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

/**
 * المطلوب الآن من المحتوى **المنشور** دائمًا، عند العرض وعند الإرسال: معاينة الموظف لمسودة لا تغيّر ما
 * يُفرض ولا ما يُختم، فالطلب الحقيقي لا يحمل بصمة نص لم يُنشر (القرار 161).
 */
export async function currentAgreement(locale: Locale): Promise<AgreementTerms | null> {
  return agreementTerms((await getPublishedContent(locale)).settings, locale);
}

/** ما وصل من النموذج: علامة المربع والنسختان اللتان رُسمتا معه. للمقارنة فقط، لا يُحفظ منه شيء. */
export interface SubmittedAgreement {
  readonly accepted: boolean;
  readonly termsVersion: string | undefined;
  readonly returnsVersion: string | undefined;
}

/** هل وافق المشتري على النص المنشور الآن بعينه؟ نشر بين العرض والإرسال يجعل موافقته على نص آخر. */
export function sawCurrentText(
  submitted: SubmittedAgreement,
  terms: Pick<AgreementTerms, "versions">,
): boolean {
  return (
    submitted.termsVersion === terms.versions.termsVersion &&
    submitted.returnsVersion === terms.versions.returnsVersion
  );
}

/**
 * الخادم هو الحكم: نموذج بلا موافقة مطلوبة، أو بموافقة على نص غير المنشور الآن، يُرفض بخطأ على حقلها
 * فيُعاد رسم المربع بالنص الجديد وتُطلب الموافقة من جديد.
 */
export function checkAgreement(
  submitted: SubmittedAgreement,
  terms: AgreementTerms | null,
): Result<true, DomainError> {
  if (terms === null || (submitted.accepted && sawCurrentText(submitted, terms))) {
    return ok(true);
  }
  return err(new DomainError("validation", "checkout.agreement_required", { field: "agreement" }));
}
