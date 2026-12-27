import { NO_SETTINGS } from "@masar/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { legalPage } from "@/test/legal-publisher";
import { siteSettings } from "../content/settings";

/** العقد المنشور (القرار 183): «غير منشور» حقيقة تُقرأ، لا تخمين حين تتعذر القراءة. */
const content = {
  mode: "published",
  settings: {} as Record<string, unknown>,
  lostSettings: [] as string[],
};
vi.mock("../content/site-content", () => ({
  getPublishedContent: () => Promise.resolve(content),
}));
const error = vi.fn();
vi.mock("../logger", () => ({ logger: { error } }));
vi.mock("../online/config", () => ({ onlinePreview: () => false }));

const { currentContract } = await import("./current");

beforeEach(() => {
  content.mode = "published";
  content.lostSettings = [];
  content.settings = { ...siteSettings(NO_SETTINGS) };
  error.mockClear();
});

describe.each(["club", "yalla"] as const)("عقد %s", (brand) => {
  const id = brand === "club" ? "legal.contract" : "legal.yallaContract";

  it("لم يُنشر قط: لا عقد، والشراء كما كان", async () => {
    expect(await currentContract(brand)).toBeNull();
    expect(error).not.toHaveBeenCalled();
  });

  it("منشور، ومنه آخر قراءة سليمة أثناء عطل: يُطلب", async () => {
    content.settings[id] = legalPage("بند");
    expect((await currentContract(brand))?.brand).toBe(brand);
  });

  it("لقطة لا تُقرأ، أو سقط منها هذا العقد: يتوقف؛ وسقوط غيره لا يمسّه", async () => {
    const other = brand === "club" ? "legal.yallaContract" : "legal.contract";
    for (const lost of ["setting:*", `setting:${id}`]) {
      content.lostSettings = ["setting:club.social", lost];
      await expect(currentContract(brand)).rejects.toThrow("checkout.unavailable");
    }
    content.lostSettings = ["setting:club.social", `setting:${other}`];
    expect(await currentContract(brand)).toBeNull();
  });

  it("تعذّرت القراءة ولا سليمة قبلها: يتوقف الشراء بخطأ عام، ولا يُباع بلا توقيع", async () => {
    content.mode = "defaults";
    await expect(currentContract(brand)).rejects.toThrow("checkout.unavailable");
    expect(error).toHaveBeenCalledWith("contract.current_read_failed", expect.anything());
  });
});
