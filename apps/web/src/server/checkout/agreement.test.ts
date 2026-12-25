import { createHash } from "node:crypto";
import { legalTextVersion, type SettingValues } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { agreementLinks, agreementTerms, checkAgreement } from "./agreement";

type Page = SettingValues["legal.terms"];

const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function page(body: string, overrides: Partial<Page> = {}): Page {
  return {
    published: true,
    reviewed: true,
    updatedOn: "2026-09-01",
    intro: { ar: "", en: "" },
    sections: [{ heading: { ar: "قسم", en: "Section" }, body: { ar: body, en: body } }],
    ...overrides,
  };
}

const TERMS = page("نص الشروط");
const RETURNS = page("نص الاسترجاع");
const LIVE = { "legal.terms": TERMS, "legal.returns": RETURNS };

describe("agreementTerms", () => {
  it("الصفحتان منشورتان ⇒ الروابط ونسخة كل نص ببصمته", () => {
    expect(agreementTerms(LIVE, "ar")).toEqual({
      links: agreementLinks(LIVE, "ar"),
      versions: {
        termsVersion: legalTextVersion(TERMS, sha256Hex),
        returnsVersion: legalTextVersion(RETURNS, sha256Hex),
      },
    });
    const versions = agreementTerms(LIVE, "ar")?.versions;
    expect(versions?.termsVersion).toMatch(/^[0-9a-f]{64}$/);
    expect(versions?.termsVersion).not.toBe(versions?.returnsVersion);
  });

  it("النسخة لا تتبع لغة المشتري: النص بلغتيه نسخة واحدة", () => {
    expect(agreementTerms(LIVE, "en")?.versions).toEqual(agreementTerms(LIVE, "ar")?.versions);
  });

  it.each<readonly [string, Partial<Page>]>([
    ["غير منشورة", { published: false }],
    ["بلا مراجعة قانونية", { reviewed: false }],
    ["بلا أقسام", { sections: [] }],
  ])("إحدى الصفحتين %s ⇒ لا موافقة مطلوبة ولا نسخة تُحفظ", (_name, overrides) => {
    expect(agreementTerms({ ...LIVE, "legal.terms": page("نص", overrides) }, "ar")).toBeNull();
    expect(agreementTerms({ ...LIVE, "legal.returns": page("نص", overrides) }, "ar")).toBeNull();
  });

  it("إعادة نشر الشروط بنص آخر تغيّر نسختها وحدها", () => {
    const before = agreementTerms(LIVE, "ar")?.versions;
    const after = agreementTerms({ ...LIVE, "legal.terms": page("نص معدَّل") }, "ar")?.versions;
    expect(after?.termsVersion).not.toBe(before?.termsVersion);
    expect(after?.returnsVersion).toBe(before?.returnsVersion);
  });
});

describe("checkAgreement", () => {
  const links = agreementLinks(LIVE, "ar");

  it("مطلوبة وبلا علامة ⇒ خطأ على حقلها", () => {
    const result = checkAgreement(false, links);
    expect(result.ok ? null : [result.error.reason, result.error.field]).toEqual([
      "checkout.agreement_required",
      "agreement",
    ]);
  });

  it("مطلوبة ومعها العلامة، أو غير مطلوبة ⇒ مقبول", () => {
    expect(checkAgreement(true, links).ok).toBe(true);
    expect(checkAgreement(false, null).ok).toBe(true);
  });
});
