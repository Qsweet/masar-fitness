import { describe, expect, it } from "vitest";
import { MAX_EMAIL_INPUT_LENGTH } from "@/config/checkout";
import { EMAIL_LENGTH_MAX } from "@/features/online/model";
import { parseCustomerEmail } from "./email";

describe("parseCustomerEmail", () => {
  it("يقصّ الطرفين ويوحّد الحروف الصغيرة", () => {
    expect(parseCustomerEmail("  Buyer.Name+Gym@Example.COM ")).toEqual({
      ok: true,
      value: "buyer.name+gym@example.com",
    });
  });

  it.each([
    ["", "buyer.email_required"],
    ["   ", "buyer.email_required"],
    ["buyer", "buyer.email_invalid"],
    ["buyer@example", "buyer.email_invalid"],
    ["buyer@@example.com", "buyer.email_invalid"],
    ["a b@example.com", "buyer.email_invalid"],
    [`${"a".repeat(MAX_EMAIL_INPUT_LENGTH)}@example.com`, "buyer.email_invalid"],
  ])("يرفض %j بـ%s على حقل email", (input, reason) => {
    const result = parseCustomerEmail(input);
    expect(result.ok ? null : [result.error.field, result.error.reason]).toEqual(["email", reason]);
  });

  it("الحد نفسه في الشراءين", () => {
    expect(MAX_EMAIL_INPUT_LENGTH).toBe(EMAIL_LENGTH_MAX);
  });
});
