import { describe, expect, it } from "vitest";
import {
  GA_SESSION_WINDOW_MS,
  gaSessionCookieName,
  gaSessionId,
  gaSessionIdForSend,
} from "./identifiers";

/** القرار 172: رقم جلسة GA4 يُنقل من كوكي الوسم كما هو، وما خالف صيغتيه لا يُحفظ. */
const SESSION = "1766700000";

describe("اسم كوكي جلسة GA4", () => {
  it("‎_ga_‎ ثم معرّف القياس بلا G-، وnull لمعرّف خارج نمطه", () => {
    expect(gaSessionCookieName("G-ABC1234")).toBe("_ga_ABC1234");
    expect(gaSessionCookieName(undefined)).toBeNull();
    expect(gaSessionCookieName("")).toBeNull();
    expect(gaSessionCookieName("GTM-ABC1234")).toBeNull();
    expect(gaSessionCookieName("G-abc1234")).toBeNull();
    expect(gaSessionCookieName("G-ABC;x=1")).toBeNull();
  });
});

describe("رقم الجلسة من الكوكي", () => {
  it("الصيغة القديمة GS1: الحقل الثالث", () => {
    expect(gaSessionId(`GS1.1.${SESSION}.3.1.1766700120.60.0.0`)).toBe(SESSION);
    expect(gaSessionId(`GS1.1.${SESSION}`)).toBe(SESSION);
  });

  it("الصيغة الحالية GS2: الحقل s", () => {
    expect(gaSessionId(`GS2.1.s${SESSION}$o3$g1$t1766700120$j60$l0$h0`)).toBe(SESSION);
    expect(gaSessionId(`GS2.1.s${SESSION}$o1$g0$t${SESSION}$j60$l0$h0$dAbC-_x9=`)).toBe(SESSION);
    expect(gaSessionId(`GS2.1.s${SESSION}`)).toBe(SESSION);
  });

  it.each([
    ["غائب", undefined],
    ["فارغ", ""],
    ["نسخة مجهولة", `GS3.1.s${SESSION}$o1`],
    ["GS1 برقم غير رقمي", "GS1.1.17667x0000.3.1"],
    ["GS1 برقم قصير", "GS1.1.176670000.3.1"],
    ["GS1 برقم طويل", "GS1.1.17667000001.3.1"],
    ["GS1 بحقل غير رقمي", `GS1.1.${SESSION}.3.x`],
    ["GS1 بذيل زائد", `GS1.1.${SESSION}.3.1\n`],
    ["GS2 بلا s", `GS2.1.${SESSION}$o3`],
    ["GS2 برقم طويل", `GS2.1.s${SESSION}1$o3`],
    ["GS2 برقم سالب", "GS2.1.s-766700000$o3"],
    ["GS2 بمسافة", `GS2.1.s${SESSION}$o3 $g1`],
    ["GS2 بمحرف تحكم", `GS2.1.s${SESSION}$o3\u0007`],
    ["GS2 بحقل فارغ", `GS2.1.s${SESSION}$$o3`],
    ["GS2 بحقل طويل جدًا", `GS2.1.s${SESSION}$d${"x".repeat(129)}`],
    ["GS2 بحقول كثيرة جدًا", `GS2.1.s${SESSION}${"$o1".repeat(17)}`],
    ["بادئة زائدة", ` GS2.1.s${SESSION}`],
    ["كوكي _ga لا كوكي الجلسة", "GA1.1.1234567890.1700000000"],
  ])("مرفوض: %s", (_label, value) => {
    expect(gaSessionId(value)).toBeNull();
  });
});

describe("مهلة 24 ساعة من بدء الجلسة", () => {
  const start = Number(SESSION) * 1000;

  it("داخل المهلة يُرسل، وعند حدها بالضبط، وبعدها يُحذف", () => {
    expect(gaSessionIdForSend(SESSION, new Date(start + 60_000))).toBe(SESSION);
    expect(gaSessionIdForSend(SESSION, new Date(start + GA_SESSION_WINDOW_MS))).toBe(SESSION);
    expect(gaSessionIdForSend(SESSION, new Date(start + GA_SESSION_WINDOW_MS + 1))).toBeNull();
  });

  it("ساعة متصفح متقدمة قليلًا تُقبل، وجلسة من مستقبل بعيد لا", () => {
    expect(gaSessionIdForSend(SESSION, new Date(start - 120_000))).toBe(SESSION);
    expect(gaSessionIdForSend(SESSION, new Date(start - GA_SESSION_WINDOW_MS - 1))).toBeNull();
  });

  it("بلا رقم جلسة لا شيء", () => {
    expect(gaSessionIdForSend(null, new Date(start))).toBeNull();
  });
});
