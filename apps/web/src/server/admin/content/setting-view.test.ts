import type { DraftRow } from "@masar/db";
import {
  draftSettings,
  EMPTY_SLIDER,
  NO_SETTINGS,
  parseSettings,
  settingKey,
  SETTING_LOCALE,
  type SettingId,
} from "@masar/domain";
import { describe, expect, it, vi } from "vitest";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";

vi.mock("server-only", () => ({}));
vi.mock("../../db", () => ({ getDb: () => ({}) }));

const { canEditSetting, SETTING_GROUPS, settingPreviewPath, settingView } =
  await import("./setting-view");
type State = Parameters<typeof settingView>[0];

function row(id: SettingId, raw: unknown): DraftRow {
  return {
    key: settingKey(id),
    locale: SETTING_LOCALE,
    value: null,
    raw,
    lockToken: "77",
    updatedBy: "s",
    updatedAt: new Date("2026-11-28T10:00:00Z"),
  };
}

function state(rows: readonly DraftRow[], published: Record<string, unknown> = {}): State {
  return {
    rows,
    draft: { texts: new Map(), dropped: [] },
    settings: draftSettings(rows),
    slider: {
      settings: EMPTY_SLIDER.settings,
      settingsToken: "",
      settingsUpdatedAt: null,
      slides: [],
    },
    published: {
      head: null,
      texts: new Map(),
      slider: EMPTY_SLIDER,
      settings:
        Object.keys(published).length === 0 ? NO_SETTINGS : parseSettings(published).settings,
    },
  };
}

const SOCIAL = { ...SITE_SETTING_DEFAULTS["club.social"], x: "" };

describe("عرض الإعداد في اللوحة", () => {
  it("بلا تجاوز: الافتراضي، ورمز القفل الغائب، وعدّ المعلَّق", () => {
    const faq = settingView(state([]), "home.faq", "owner");
    expect(faq).toMatchObject({ status: "default", lockToken: "", overridden: false, pending: 4 });
    expect(faq.values["items.0.question.ar"]).toBe("هل في النادي مسبح وساونا وجاكوزي؟");
    expect(settingView(state([]), "club.contact", "owner").pending).toBe(0);
    // الصفحة القانونية غير المراجَعة تُعدّ بندًا واحدًا يحتاج مراجعة
    expect(settingView(state([]), "legal.terms", "owner").pending).toBe(1);
  });

  it("مسودة تخالف المنشور، ثم منشور حين يتطابقان", () => {
    const draft = settingView(state([row("club.social", SOCIAL)]), "club.social", "owner");
    expect(draft).toMatchObject({ status: "draft", lockToken: "77", overridden: true });
    expect(draft.values.x).toBe("");
    const live = state([row("club.social", SOCIAL)], { "club.social": SOCIAL });
    expect(settingView(live, "club.social", "owner").status).toBe("published");
    // عودة إلى الافتراضي في المسودة والمنشور ما زال تجاوزًا: مسودة
    const reverting = state([row("club.social", null)], { "club.social": SOCIAL });
    expect(settingView(reverting, "club.social", "owner")).toMatchObject({
      status: "draft",
      overridden: false,
    });
  });

  it("حقائق النادي والقانون للمالك والمدير، والمحتوى للمحرر أيضًا", () => {
    expect(canEditSetting("editor", "home.faq")).toBe(true);
    expect(canEditSetting("editor", "club.contact")).toBe(false);
    expect(canEditSetting("editor", "legal.terms")).toBe(false);
    expect(canEditSetting("editor", "legal.yallaTerms")).toBe(false);
    expect(canEditSetting("manager", "club.contact")).toBe(true);
    expect(canEditSetting("sales", "home.faq")).toBe(false);
    expect(settingView(state([]), "club.hours", "editor").canEdit).toBe(false);
  });

  it("كل إعداد في مجموعة واحدة، ووجهة معاينته صفحته", () => {
    const grouped = Object.values(SETTING_GROUPS).flat();
    expect(grouped).toHaveLength(Object.keys(SITE_SETTING_DEFAULTS).length);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(settingPreviewPath("legal.returns")).toBe("/returns");
    expect(settingPreviewPath("legal.yallaTerms")).toBe("/online/terms");
    expect(SETTING_GROUPS.yalla).toEqual([
      "legal.yallaTerms",
      "legal.yallaReturns",
      "legal.yallaContract",
      "yalla.trial",
    ]);
    expect(settingPreviewPath("yalla.trial")).toBe("/online/trial");
    expect(SETTING_GROUPS.pages).toContain("legal.contract");
    expect(settingPreviewPath("legal.contract")).toBe("/contract");
    expect(settingPreviewPath("legal.installments")).toBe("/installment-terms");
    expect(settingPreviewPath("legal.yallaContract")).toBe("/online/contract");
    expect(SETTING_GROUPS.pages).not.toContain("legal.yallaTerms");
    expect(settingPreviewPath("program.rehab")).toBe("/programs/rehab");
    expect(settingPreviewPath("home.faq")).toBe("/");
  });
});
