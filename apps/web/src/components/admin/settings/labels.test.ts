import { SETTING_IDS, SETTINGS, type FieldSpec } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import type { SettingText } from "@/i18n/admin/settings-ar";
import { fieldHint, fieldId, fieldLabel, optionLabel } from "./labels";

const dictionary = getAdminDictionary();
const items: Readonly<Record<string, SettingText>> = dictionary.settings.items;

/** كل أسماء الحقول والمجموعات والقوائم في شكل، بمسارها بلا فهارس. */
function paths(shape: Readonly<Record<string, FieldSpec>>, parent = ""): string[] {
  return Object.entries(shape).flatMap(([name, spec]) => {
    const path = parent === "" ? name : `${parent}.${name}`;
    if (spec.kind === "group") {
      return [path, ...paths(spec.shape, path)];
    }
    return spec.kind === "list" ? [path, ...paths(spec.item, path)] : [path];
  });
}

function choices(shape: Readonly<Record<string, FieldSpec>>): [string, readonly string[]][] {
  return Object.entries(shape).flatMap(([name, spec]): [string, readonly string[]][] => {
    if (spec.kind === "choice") {
      return [[name, spec.options]];
    }
    if (spec.kind === "group") {
      return choices(spec.shape);
    }
    return spec.kind === "list" ? choices(spec.item) : [];
  });
}

describe("تسميات حقول الإعدادات في قاموس اللوحة", () => {
  it.each(SETTING_IDS)("%s: لكل حقل تسمية عربية ولكل خيار اسم", (id) => {
    const text = items[id];
    expect(text, id).toBeDefined();
    if (text === undefined) {
      return;
    }
    for (const path of paths(SETTINGS[id].shape)) {
      expect(fieldLabel(text, path), `${id} ${path}`).not.toBe(path);
    }
    for (const [name, options] of choices(SETTINGS[id].shape)) {
      for (const option of options) {
        expect(optionLabel(text, name, option), `${id} ${name}=${option}`).not.toBe(option);
      }
    }
  });

  it("التسمية بأقصر لاحقة، بلا فهرس ولا لغة", () => {
    const hours = items["club.hours"];
    const faq = items["home.faq"];
    expect(hours && fieldLabel(hours, "specials.0.gym.satThu.opens")).toBe("يفتح");
    expect(hours && fieldLabel(hours, "gym.fri")).toBe("الجمعة");
    expect(faq && fieldLabel(faq, "items.2.question.ar")).toBe("السؤال");
    expect(faq && fieldLabel(faq, "items.n")).toBe("الأسئلة");
    expect(faq && fieldHint(faq, "items.0.pending")).toContain("الموقع القديم");
    expect(fieldId("items.0.question.ar")).toBe("f-items-0-question-ar");
  });

  it("لكل سبب رفض إعداد نص في القاموس", () => {
    const reasons = [
      "settings.required",
      "settings.pending_visible",
      "settings.consent_required",
      "settings.legal_review_required",
      "settings.period_overlap",
      "settings.count_min",
      "content.setting_invalid",
      ...["phone", "mobile", "email", "digits", "int", "year", "decimal", "rating"].map(
        (format) => `settings.format_${format}`,
      ),
      ...["date", "time", "plusCode", "path", "url", "plain"].map(
        (format) => `settings.format_${format}`,
      ),
    ];
    for (const reason of reasons) {
      expect(Object.hasOwn(dictionary.errors, reason), reason).toBe(true);
    }
  });
});
