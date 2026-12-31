import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { defaultDictionary } from "@/i18n/dictionaries";
import { serviceViews } from "./services-view";

const SOURCES = {
  dictionary: defaultDictionary("ar"),
  settings: SITE_SETTING_DEFAULTS,
  locale: "ar",
} as const;

describe("سعر البرنامج في بطاقة الرئيسية", () => {
  it("الأقل «تبدأ من»، والباقة الوحيدة بسعرها، وما لا يُباع بلا سعر", () => {
    const [training, rehab, swimming] = serviceViews(SOURCES, {
      personalTraining: [money(127_500), money(67_500), money(289_000)],
      rehab: [],
      swimming: [money(69_000)],
    });
    expect(training?.price).toMatchObject({ parts: { amount: "675" }, single: false });
    expect(rehab?.price).toBeNull();
    expect(swimming?.price).toMatchObject({ parts: { amount: "690" }, single: true });
  });
});
