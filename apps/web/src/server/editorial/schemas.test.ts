import { describe, expect, it } from "vitest";
import { FAKE_ARTICLE } from "./fake-script";
import { articleOutput, outputSchema, parseOutput, researchOutput } from "./schemas";

describe("مخططات المخرجات", () => {
  it("المرسَل بلا ما يرفضه structured outputs: لا oneOf ولا أطوال ولا $schema، وكل كائن مغلق", () => {
    const sent = JSON.stringify(outputSchema(articleOutput));
    for (const key of ['"oneOf"', '"minLength"', '"maxLength"', '"$schema"', '"pattern"']) {
      expect(sent).not.toContain(key);
    }
    expect(sent).toContain('"anyOf"');
    const objects = sent.match(/"type":"object"/gu)?.length ?? 0;
    expect(sent.match(/"additionalProperties":false/gu)?.length).toBe(objects);
    expect(JSON.stringify(outputSchema(researchOutput))).not.toContain("minItems");
  });

  it("الفحص المحلي يبقي القيود: نص فارغ مرفوض، وJSON معطوب null", () => {
    expect(parseOutput(articleOutput, JSON.stringify(FAKE_ARTICLE))).not.toBeNull();
    const blank = JSON.stringify(FAKE_ARTICLE).replace('"كم مرة أتمرن في الأسبوع؟"', '""');
    expect(parseOutput(articleOutput, blank)).toBeNull();
    expect(parseOutput(articleOutput, "{")).toBeNull();
  });
});
