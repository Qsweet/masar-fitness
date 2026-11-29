import { describe, expect, it } from "vitest";
import { hasEnglishProfile, isPublicPerson, validatePerson, type PersonInput } from "./people";

const PERSON: PersonInput = {
  slug: "coach-one",
  name: { ar: "اسم المدرب", en: "" },
  role: { ar: "مدرب", en: "" },
  credentials: { ar: "", en: "" },
  bio: { ar: "", en: "" },
  photoAssetId: null,
  canAuthor: false,
  canReview: true,
  active: false,
  consent: false,
  staffUserId: null,
};

function reasons(input: PersonInput) {
  const result = validatePerson(input);
  return result.ok ? [] : result.error;
}

describe("الأشخاص", () => {
  it("الاسم والصفة بالعربية يكفيان، والنص يُطبَّع", () => {
    const result = validatePerson({ ...PERSON, name: { ar: "  اسم   المدرب ", en: "" } });
    expect(result.ok && result.value.name.ar).toBe("اسم المدرب");
  });

  it("الاسم والصفة إلزاميان والمعرّف بحروف لاتينية", () => {
    expect(reasons({ ...PERSON, slug: "Coach One", name: { ar: "", en: "" } })).toEqual([
      { field: "slug", reason: "blog.person.slug_invalid" },
      { field: "name.ar", reason: "blog.person.required" },
    ]);
  });

  it("الإنجليزية كاملة أو غائبة", () => {
    expect(reasons({ ...PERSON, name: { ar: "اسم", en: "Name" } })).toEqual([
      { field: "role.en", reason: "blog.person.english_incomplete" },
    ]);
    const english = {
      ...PERSON,
      name: { ar: "اسم", en: "Name" },
      role: { ar: "مدرب", en: "Coach" },
    };
    expect(reasons(english)).toEqual([]);
    expect(hasEnglishProfile(english)).toBe(true);
    expect(hasEnglishProfile(PERSON)).toBe(false);
  });

  it("مؤلف أو مراجع على الأقل، وبحدود الطول", () => {
    expect(reasons({ ...PERSON, canReview: false })).toEqual([
      { field: "canReview", reason: "blog.person.no_capacity" },
    ]);
    expect(reasons({ ...PERSON, bio: { ar: "ن".repeat(1_201), en: "" } })).toEqual([
      { field: "bio.ar", reason: "blog.person.too_long" },
    ]);
  });

  it("يظهر للعامة فقط نشطًا وموافقًا", () => {
    expect(isPublicPerson({ active: true, consent: true })).toBe(true);
    expect(isPublicPerson({ active: true, consent: false })).toBe(false);
    expect(isPublicPerson({ active: false, consent: true })).toBe(false);
  });
});
