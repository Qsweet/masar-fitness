import "server-only";
import {
  ALL_SETTINGS_KEY,
  legalTextContent,
  settingKey,
  type ContractBrand,
  type ContractDocument,
  type SettingValues,
} from "@masar/domain";
import { isLegalPageLive } from "@/content/site/legal-live";
import { guardCheckout } from "../checkout/failure";
import { sha256Hex } from "../content/registry";
import { getPublishedContent } from "../content/site-content";
import { onlinePreview } from "../online/config";

/**
 * عقد كل علامة (القرار 183): إعداد مستقل بمحرر الصفحات القانونية وبوابتها. عقد النادي لكل ما يبيعه الموقع باسم
 * النادي (اشتراك، تذكرة، خدمة)، وعقد يلا ستارت لبرامجها وحدها.
 */
export const CONTRACT_SETTING_IDS = {
  club: "legal.contract",
  yalla: "legal.yallaContract",
} as const satisfies Record<ContractBrand, keyof SettingValues>;

type ContractSettings = Pick<SettingValues, (typeof CONTRACT_SETTING_IDS)[ContractBrand]>;

/** العقد المنشور بنصه وبصمته، أو null: لا يُطلب توقيع على ما لا يُقرأ. */
export function contractDocument(
  settings: ContractSettings,
  brand: ContractBrand,
): ContractDocument | null {
  const setting = settings[CONTRACT_SETTING_IDS[brand]];
  if (!isLegalPageLive(setting)) {
    return null;
  }
  const content = legalTextContent(setting);
  return { brand, content, version: sha256Hex(content) };
}

/** هل نُشر إعداد هذا العقد ولم يُقرأ؟ إعداد آخر ساقط لا يعني شيئًا هنا. */
function isLost(lost: readonly string[], brand: ContractBrand): boolean {
  return lost.includes(ALL_SETTINGS_KEY) || lost.includes(settingKey(CONTRACT_SETTING_IDS[brand]));
}

/**
 * من **المنشور** دائمًا، عند العرض وعند الإرسال. تعذّر قراءته يوقف الشراء برسالة «حاول مرة أخرى» كأي عطل
 * قاعدة: «غير منشور» تخمينًا يبيع بلا توقيع. ومثله لقطة منشورة لا تُقرأ، أو سقط منها عقد هذه العلامة. آخر قراءة سليمة تكفي. المشتري التجريبي ليلا ستارت ليس مشتريًا فلا يوقّع. */
export async function currentContract(brand: ContractBrand): Promise<ContractDocument | null> {
  if (brand === "yalla" && onlinePreview()) {
    return null;
  }
  return guardCheckout("contract.current_read_failed", async () => {
    const { settings, mode, lostSettings } = await getPublishedContent("ar");
    if (mode === "defaults" || isLost(lostSettings, brand)) {
      throw new Error("content_unavailable");
    }
    return contractDocument(settings, brand);
  });
}

/**
 * شروط التقسيط المنشورة (`legal.installments`، القرار 220)، أو null: لا يظهر التقسيط ولا يُفتح بلا نص يوقّعه
 * العميل. قراءة متعذّرة تُعامَل كعطل هنا أيضًا، والمعروضات العامة تخفيه عندها (`server/installments.ts`).
 */
export async function currentInstallmentTerms(): Promise<ContractDocument | null> {
  return guardCheckout("installments.terms_read_failed", async () => {
    const { settings, mode, lostSettings } = await getPublishedContent("ar");
    const lost = lostSettings.includes(ALL_SETTINGS_KEY);
    if (mode === "defaults" || lost || lostSettings.includes(settingKey("legal.installments"))) {
      throw new Error("content_unavailable");
    }
    const setting = settings["legal.installments"];
    if (!isLegalPageLive(setting)) {
      return null;
    }
    const content = legalTextContent(setting);
    return { brand: "club", content, version: sha256Hex(content) };
  });
}
