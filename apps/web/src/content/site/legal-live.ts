import type { SettingValues } from "@masar/domain";

/** الصفحة تُفتح حين نشرها المالك بإقرار الاعتماد وفيها قسم؛ وإلا 404 (الشرط نفسه في التذييل). */
export function isLegalPageLive(setting: SettingValues["legal.terms"]): boolean {
  return setting.published && setting.reviewed && setting.sections.length > 0;
}
