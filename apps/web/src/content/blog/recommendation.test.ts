import { describe, expect, it } from "vitest";
import { translation } from "@/test/blog-fixtures";
import { fieldsToSections } from "@/server/admin/blog/block-sections";
import { blockName, sectionsToFields } from "@/server/admin/blog/block-fields";
import { articleTarget, RECOMMENDATION_KINDS } from "./recommendation";
import { blockSchema } from "./schema";
import type { Block, Section } from "./types";

/** ربط المقال بخدمة أو باقة (القرار 151). */
function sections(...blocks: Block[]): Section[] {
  return [{ id: "s", heading: "سؤال؟", blocks }];
}

describe("وجهة التوصية", () => {
  it("كل وجهة صحيحة، والمجهولة مرفوضة", () => {
    for (const kind of RECOMMENDATION_KINDS) {
      expect(blockSchema.safeParse({ type: "recommendation", kind }).success, kind).toBe(true);
    }
    expect(blockSchema.safeParse({ type: "recommendation", kind: "shop" }).success).toBe(false);
  });

  it("الباقة المحددة مع الاشتراكات وحدها، وبمعرّف كتالوج", () => {
    const parse = (extra: object) =>
      blockSchema.safeParse({ type: "recommendation", ...extra }).success;
    expect(parse({ kind: "memberships", plan: "annual-plus-two" })).toBe(true);
    expect(parse({ kind: "memberships", plan: "باقة" })).toBe(false);
    expect(parse({ kind: "swimming", plan: "annual-plus-two" })).toBe(false);
  });

  it("المقال يتبع كتلة التوصية في نصه، وإلا فالاشتراكات", () => {
    const note: Block = { type: "note", title: "ت", text: "نص" };
    const swimming: Block = { type: "recommendation", kind: "swimming" };
    expect(articleTarget(translation({ sections: sections(note, swimming) })).kind).toBe(
      "swimming",
    );
    expect(articleTarget(translation({ sections: sections(note) })).kind).toBe("memberships");
  });

  it("باقة بقيت بعد تغيير الوجهة: الخطأ على حقل الباقة بسببه", () => {
    const fields = sectionsToFields(
      sections({ type: "recommendation", kind: "memberships", plan: "annual-plus-two" }),
    );
    const result = fieldsToSections({ ...fields, [blockName(1, "text")]: "swimming" });
    expect(result.ok ? [] : result.issues).toEqual([
      { field: "b.1.extra", reason: "blog.editor.plan_invalid" },
    ]);
  });

  it("تعود من حقول المحرر كما هي، بالباقة ومن دونها", () => {
    const written = sections(
      { type: "recommendation", kind: "memberships", plan: "annual-plus-two" },
      { type: "recommendation", kind: "online" },
    );
    expect(fieldsToSections(sectionsToFields(written))).toEqual({ ok: true, sections: written });
  });
});
