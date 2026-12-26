import "server-only";
import { legalTextVersion, type PurchaseAgreement, type SettingValues } from "@masar/domain";
import type { Metadata } from "next";
import {
  CONTRACT_ROUTES,
  YALLA_LEGAL_ROUTES,
  type LegalPage,
  type YallaPublicText,
} from "@/config/routes";
import { isLegalPageLive } from "@/content/site/legal-live";
import { contractAr } from "@/i18n/dictionaries/contract-ar";
import { onlineLegal } from "@/i18n/dictionaries/online-legal-ar";
import { sawCurrentText, type SubmittedAgreement } from "../checkout/agreement";
import { sha256Hex } from "../content/registry";
import { getPublishedContent } from "../content/site-content";
import { yallaHomeUrl, yallaOrigin } from "../public-origin";
import type { SitemapUrl } from "../sitemap/entries";
import { onlinePreview } from "./config";

/**
 * صفحتا يلا ستارت القانونيتان (القرار 177): إعدادان مستقلان عن صفحتي النادي بالمحرر والبوابة والسجل
 * أنفسها. غير المنشورة 404 ولا رابط إليها ولا سطر في الخريطة.
 */
export const YALLA_LEGAL_SETTING_IDS = {
  terms: "legal.yallaTerms",
  returns: "legal.yallaReturns",
} as const satisfies Record<LegalPage, keyof SettingValues>;

type YallaLegalSettings = Pick<SettingValues, "legal.yallaTerms" | "legal.yallaReturns">;

const PAGES: readonly LegalPage[] = ["terms", "returns"];

/** الصفحات المنشورة الآن، بترتيب عرضها. */
export function liveYallaLegalPages(settings: YallaLegalSettings): LegalPage[] {
  return PAGES.filter((page) => isLegalPageLive(settings[YALLA_LEGAL_SETTING_IDS[page]]));
}

/**
 * ما تلزم الموافقة عليه بنسختيه، أو null ما دامت إحدى الصفحتين غير منشورة: لا يُطلب من أحد الموافقة على
 * صفحة لا يستطيع قراءتها. النسخة بصمة النص نفسه (`legalTextVersion`).
 */
export function yallaAgreement(settings: YallaLegalSettings): PurchaseAgreement | null {
  if (liveYallaLegalPages(settings).length < PAGES.length) {
    return null;
  }
  return {
    termsVersion: legalTextVersion(settings["legal.yallaTerms"], sha256Hex),
    returnsVersion: legalTextVersion(settings["legal.yallaReturns"], sha256Hex),
  };
}

/** من **المنشور** دائمًا، عند العرض وعند الإرسال. المشتري التجريبي ليس مشتريًا فلا تُسجَّل له موافقة. */
export async function currentYallaAgreement(): Promise<PurchaseAgreement | null> {
  return onlinePreview() ? null : yallaAgreement((await getPublishedContent("ar")).settings);
}

export type AgreementProblem = "required" | "changed";

/**
 * الخادم هو الحكم. `changed`: ما عُرض على المشتري غير المنشور الآن (نُشر نص آخر، أو نُشرت الصفحتان أو
 * أُخفيتا بعد فتح النموذج)، فموافقته على شيء آخر ولو وضع العلامة.
 */
export function yallaAgreementProblem(
  submitted: SubmittedAgreement,
  versions: PurchaseAgreement | null,
): AgreementProblem | null {
  const sawCurrent =
    versions === null
      ? submitted.termsVersion === undefined && submitted.returnsVersion === undefined
      : sawCurrentText(submitted, { versions });
  if (!sawCurrent) {
    return "changed";
  }
  return submitted.accepted ? null : "required";
}

export function yallaSitemapUrls(settings: YallaLegalSettings): SitemapUrl[] {
  const legal = liveYallaLegalPages(settings).map((page) => ({
    loc: `${yallaOrigin()}${YALLA_LEGAL_ROUTES[page]}`,
    alternates: {},
  }));
  return [{ loc: yallaHomeUrl(), alternates: {} }, ...legal];
}

/** نص الشاشة من إعدادها: الصفحتان القانونيتان، والعقد بإعداده المستقل (القرار 183). */
export function yallaPublicText(
  settings: Pick<SettingValues, keyof YallaLegalSettings | "legal.yallaContract">,
  page: YallaPublicText,
): SettingValues["legal.yallaTerms"] {
  return page === "contract"
    ? settings["legal.yallaContract"]
    : settings[YALLA_LEGAL_SETTING_IDS[page]];
}

/** العقد يُقرأ من صفحة الدفع ولا يُفهرس. */
export function yallaLegalMetadata(page: YallaPublicText): Metadata {
  const contract = page === "contract";
  const title = contract ? contractAr.titles.yalla : onlineLegal[page].title;
  const index = process.env.SITE_INDEXABLE === "true" && !contract;
  const path = contract ? CONTRACT_ROUTES.yalla : YALLA_LEGAL_ROUTES[page];
  return {
    metadataBase: new URL(yallaOrigin()),
    title: { absolute: `${title} | يلا ستارت` },
    description: contract ? null : onlineLegal[page].metaDescription,
    alternates: { canonical: `${yallaOrigin()}${path}` },
    robots: { index, follow: index },
  };
}
