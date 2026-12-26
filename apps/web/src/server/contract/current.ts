import "server-only";
import {
  legalTextContent,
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

/**
 * من **المنشور** دائمًا، عند العرض وعند الإرسال. تعذّر قراءته يوقف الشراء برسالة «حاول مرة أخرى» كأي عطل
 * قاعدة: «غير منشور» تخمينًا يبيع بلا توقيع. آخر قراءة سليمة تكفي. المشتري التجريبي ليلا ستارت ليس مشتريًا فلا يوقّع. */
export async function currentContract(brand: ContractBrand): Promise<ContractDocument | null> {
  if (brand === "yalla" && onlinePreview()) {
    return null;
  }
  return guardCheckout("contract.current_read_failed", async () => {
    const { settings, mode } = await getPublishedContent("ar");
    if (mode === "defaults") {
      throw new Error("content_unavailable");
    }
    return contractDocument(settings, brand);
  });
}
