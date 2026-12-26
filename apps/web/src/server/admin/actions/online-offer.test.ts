import type { changeDigitalOffer as changeOffer } from "@masar/db";
import { DomainError, err, ok } from "@masar/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** حفظ برنامج يلا ستارت من اللوحة عند حدّه (EA-049). تغيير النسخة نفسه مختبر في `packages/db`. */
const VERSION_ID = "018f4e2a-0000-7000-8000-0000000000a1";
const STAFF_ID = "018f4e2a-0000-7000-8000-000000000001";
const PROGRAMS = "/admin/online/programs";
const PROGRAM = {
  sessions: [],
  meals: [{ key: "m1", slot: "lunch", title: "وجبة اختبار", ingredients: ["أرز"], minutes: 10 }],
  terms: "شروط الاختبار",
};

const redirect = vi.fn((path: string) => {
  throw new Error(`NEXT_REDIRECT ${path}`);
});
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const requireStaff = vi.fn();
vi.mock("../guard", () => ({ requireStaff }));
const changeDigitalOffer = vi.fn<typeof changeOffer>();
vi.mock("@masar/db", () => ({ changeDigitalOffer, staffActor: (id: string) => `staff:${id}` }));
vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
vi.mock("@/server/online/portal", () => ({ readAnswers: vi.fn(), readExtendedProfile: vi.fn() }));
vi.mock("@/server/online/vault", () => ({
  protect: vi.fn(),
  sealText: vi.fn(),
  supportCasePurpose: vi.fn(),
}));

const { updateDigitalOfferContentAction } = await import("./online");

function form(overrides: Record<string, string> = {}): FormData {
  const fields = {
    versionId: VERSION_ID,
    accessDays: "90",
    waterCups: "10",
    proteinGrams: "150",
    contentJson: JSON.stringify(PROGRAM),
    ...overrides,
  };
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

/** مسار التحويل الذي ينتهي به كل حفظ. */
async function save(overrides?: Record<string, string>): Promise<string> {
  await expect(updateDigitalOfferContentAction(form(overrides))).rejects.toThrow("NEXT_REDIRECT");
  return redirect.mock.lastCall?.[0] ?? "";
}

function signIn(role: string) {
  requireStaff.mockResolvedValue({ staff: { id: STAFF_ID, clubId: "session-club", role } });
}

beforeEach(() => {
  vi.clearAllMocks();
  signIn("owner");
  changeDigitalOffer.mockResolvedValue(
    ok({ written: "content", versionId: VERSION_ID, sharedWith: 0 }),
  );
});

describe("updateDigitalOfferContentAction", () => {
  it("النادي والفاعل من الجلسة لا من النموذج، والقيم كما أُرسلت", async () => {
    await save({ clubId: "form-club", staffId: "form-staff" });
    expect(requireStaff).toHaveBeenCalledWith("catalog.write");
    expect(changeDigitalOffer.mock.lastCall?.[1]).toMatchObject({
      clubId: "session-club",
      staffId: STAFF_ID,
      actor: `staff:${STAFF_ID}`,
      versionId: VERSION_ID,
      accessDays: 90,
      content: { ...PROGRAM, targetOverride: { waterCups: 10, proteinGrams: 150 } },
    });
  });

  it("سطر التدقيق يقارن بالمحتوى السابق الذي تقرؤه الخدمة تحت القفل", async () => {
    await save({ waterCups: "" });
    const previous = {
      ...PROGRAM,
      goals: { waterCups: 8, proteinGrams: 143 },
      targetOverride: { proteinGrams: 120 },
    };
    expect(changeDigitalOffer.mock.lastCall?.[1].auditData(previous)).toEqual({
      waterOverrideBefore: null,
      waterOverrideAfter: null,
      proteinOverrideBefore: 120,
      proteinOverrideAfter: 150,
      legacyWaterCups: 8,
      legacyProteinGrams: 143,
    });
  });

  it("صلاحية النشر تُمرَّر حسب دور الموظف", async () => {
    await save();
    expect(changeDigitalOffer.mock.lastCall?.[1]).toMatchObject({ canChangePublished: true });
    // الحارس مستبدل، فالمحرر يصل إلى هنا: دور بلا `catalog.publish`
    signIn("editor");
    await save();
    expect(changeDigitalOffer.mock.lastCall?.[1]).toMatchObject({ canChangePublished: false });
  });

  it("saved=version لنسخة جديدة و saved=1 لتعديل المحتوى", async () => {
    expect(await save()).toBe(`${PROGRAMS}?saved=1`);
    changeDigitalOffer.mockResolvedValue(
      ok({ written: "version", versionId: "new", sharedWith: 0 }),
    );
    expect(await save()).toBe(`${PROGRAMS}?saved=version`);
  });

  it.each([
    ["catalog.stale_edit", "not_current"],
    ["catalog.version_overlap", "not_current"],
    ["catalog.publish_required", "publish_required"],
    ["catalog.product_not_found", "not_found"],
    ["catalog.access_days_invalid", "days_invalid"],
    ["catalog.anything_else", "invalid"],
  ])("الرفض %s يعود بالرمز %s", async (reason, code) => {
    changeDigitalOffer.mockResolvedValue(err(new DomainError("conflict", reason)));
    expect(await save()).toBe(`${PROGRAMS}?error=${code}`);
  });

  it("السعر بالهللة من حقله، والفارغ يبقيه؛ والمشاركة من خانتها وحدها", async () => {
    await save();
    expect(changeDigitalOffer.mock.lastCall?.[1]).toMatchObject({
      priceMinor: undefined,
      shareContent: false,
    });
    await save({ price: "1,299.50", shareContent: "1" });
    expect(changeDigitalOffer.mock.lastCall?.[1]).toMatchObject({
      priceMinor: 129_950,
      shareContent: true,
    });
  });

  it.each(["0", "-5", "abc", "12.345"])("سعر غير صالح «%s»: لا نداء للخدمة", async (price) => {
    expect(await save({ price })).toBe(`${PROGRAMS}?error=price_invalid`);
    expect(changeDigitalOffer).not.toHaveBeenCalled();
  });

  it("مدة خارج الحدود أو محتوى غير صالح: لا نداء للخدمة", async () => {
    expect(await save({ accessDays: "6" })).toBe(`${PROGRAMS}?error=invalid`);
    expect(await save({ contentJson: "{oops" })).toBe(`${PROGRAMS}?error=invalid_json`);
    expect(await save({ contentJson: "{}" })).toBe(`${PROGRAMS}?error=invalid_program`);
    expect(changeDigitalOffer).not.toHaveBeenCalled();
  });
});
