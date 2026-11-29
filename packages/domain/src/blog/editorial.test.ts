import { describe, expect, it } from "vitest";
import { excerptFoundIn, normalizeForMatch, wordOverlap } from "./editorial-text";
import { generationDue, parseTopicInput, topicAfterFailure } from "./editorial";

const TZ = "Asia/Riyadh";
const at = (day: string) => new Date(`${day}T07:00:00Z`);

describe("وتيرة المسودات (أيام النادي)", () => {
  it("بلا دورات سابقة: حان الموعد", () => {
    expect(generationDue({ cadence: 3, now: at("2026-12-01"), timeZone: TZ, runs: [] })).toBe(true);
  });

  it("الوتيرة 3: لا محاولة قبل مضي يومين على آخرها، أيًّا كانت نتيجتها", () => {
    const runs = [{ startedAt: at("2026-12-01"), status: "failed" }];
    expect(generationDue({ cadence: 3, now: at("2026-12-02"), timeZone: TZ, runs })).toBe(false);
    expect(generationDue({ cadence: 3, now: at("2026-12-03"), timeZone: TZ, runs })).toBe(true);
  });

  it("الوتيرة 3: ثلاث مسودات في سبعة أيام تكفي حتى يخرج أقدمها من النافذة", () => {
    const runs = ["2026-12-01", "2026-12-03", "2026-12-05"].map((day) => ({
      startedAt: at(day),
      status: "succeeded",
    }));
    expect(generationDue({ cadence: 3, now: at("2026-12-07"), timeZone: TZ, runs })).toBe(false);
    expect(generationDue({ cadence: 3, now: at("2026-12-08"), timeZone: TZ, runs })).toBe(true);
  });

  it("الوتيرة 7: مسودة كل يوم، ولا ثانية في اليوم نفسه", () => {
    const runs = [{ startedAt: at("2026-12-01"), status: "succeeded" }];
    expect(generationDue({ cadence: 7, now: at("2026-12-01"), timeZone: TZ, runs })).toBe(false);
    expect(generationDue({ cadence: 7, now: at("2026-12-02"), timeZone: TZ, runs })).toBe(true);
  });

  it("اليوم بمنطقة النادي: 23:30 بتوقيت الرياض يوم واحد مع صباحه", () => {
    const runs = [{ startedAt: new Date("2026-12-01T04:00:00Z"), status: "failed" }];
    const late = new Date("2026-12-01T20:30:00Z");
    expect(generationDue({ cadence: 7, now: late, timeZone: TZ, runs })).toBe(false);
  });
});

describe("موضوعات القائمة", () => {
  const valid = {
    titleIdea: "كم مرة أتمرن في الأسبوع؟",
    keyword: "عدد أيام التمرين",
    intent: "informational",
    locale: "ar",
    blogTopic: "training",
    priority: "2",
  };

  it("موضوع صحيح مطبَّع", () => {
    const parsed = parseTopicInput({ ...valid, titleIdea: "  كم مرة   أتمرن؟ " });
    expect(parsed.ok && parsed.value).toMatchObject({ titleIdea: "كم مرة أتمرن؟", priority: 2 });
  });

  it("كل الأخطاء معًا: فارغ، ونية مجهولة، وأولوية خارج 1..5", () => {
    const parsed = parseTopicInput({ ...valid, keyword: " ", intent: "spam", priority: "9" });
    expect(parsed.ok ? [] : parsed.error.map((issue) => issue.field)).toEqual([
      "keyword",
      "intent",
      "priority",
    ]);
  });

  it("الفشل الثاني يخرج الموضوع من الانتظار", () => {
    expect(topicAfterFailure(0)).toEqual({ attempts: 1, status: "queued" });
    expect(topicAfterFailure(1)).toEqual({ attempts: 2, status: "failed" });
  });
});

describe("تطبيع المطابقة", () => {
  it("التشكيل والتطويل وصور الألف والمسافات وعلامات الاقتباس لا تمنع المطابقة", () => {
    expect(normalizeForMatch("  إِنَّ   الـنشاطَ “البدني” ")).toBe(
      normalizeForMatch('ان النشاط "البدني"'),
    );
  });

  it("المقطع موجود بعد التطبيع، والقصير جدًا لا يُقبل دليلًا", () => {
    const page =
      "<p>Adults should do at least 150–300 minutes of moderate-intensity aerobic physical activity.</p>";
    expect(excerptFoundIn(page, "at least 150-300 minutes of moderate-intensity aerobic")).toBe(
      true,
    );
    expect(excerptFoundIn(page, "at least 150 minutes of vigorous activity every day")).toBe(false);
    expect(excerptFoundIn(page, "Adults")).toBe(false);
  });

  it("تشابه الكلمات: «ال» والتطبيع لا يفرّقان، والمختلف قليل التشابه", () => {
    expect(wordOverlap("عدد أيام التمرين", "أيام التمرين وعددها")).toBeGreaterThanOrEqual(0.5);
    expect(wordOverlap("عدد أيام التمرين", "الصيام والبروتين")).toBe(0);
  });
});
