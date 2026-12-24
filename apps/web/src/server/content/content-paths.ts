import type { SettingValues } from "@masar/domain";
import { LEGAL_SETTING_IDS } from "@/components/pages/legal-page";
import { isLegalPageLive } from "@/content/site/legal-live";
import { LEGAL_ROUTES, PROGRAM_ROUTES, ROUTES, type LegalPage } from "@/config/routes";

const LEGAL_PAGES: readonly LegalPage[] = ["terms", "returns"];

/**
 * صفحات المحتوى التي تردّ 200 الآن، لخريطة الموقع: صفحة الموقع وصفحات البرامج دائمًا، والصفحتان
 * القانونيتان حين نشرهما المالك وحده (قبلها 404، فلا تدخلان الخريطة).
 */
export function publishedContentPaths(settings: SettingValues): string[] {
  return [
    ROUTES.location,
    ...Object.values(PROGRAM_ROUTES),
    ...LEGAL_PAGES.filter((page) => isLegalPageLive(settings[LEGAL_SETTING_IDS[page]])).map(
      (page) => LEGAL_ROUTES[page],
    ),
  ];
}
