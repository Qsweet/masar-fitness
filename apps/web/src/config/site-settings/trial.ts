import type { SettingValues } from "@masar/domain";

/** مقترح القرار 184: ثلاثة أيام، ومغلقة حتى يفعّلها المالك من اللوحة وينشر. */
export const TRIAL_DEFAULT: SettingValues["yalla.trial"] = {
  enabled: false,
  days: "3",
  meals: false,
};
