import type { OrderDetail, OrderMessageView } from "@masar/db";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { OrderMessages } from "./order-messages";

/** ما يراه الموظف عن رسائل الطلب: «لم تُرسل» غير «ربما وصلت»، ولا قسم لطلب بلا رسائل. */
const text = getAdminDictionary().sales.messages;

function html(messages: readonly OrderMessageView[]): string {
  const detail = { messages, order: { timeZone: "Asia/Riyadh" } } as unknown as OrderDetail;
  return renderToStaticMarkup(createElement(OrderMessages, { detail, text }));
}

describe("رسائل العميل في صفحة الطلب", () => {
  it("تعرض الحالتين باسميهما", () => {
    const attemptedAt = new Date("2026-12-23T10:00:00Z");
    const markup = html([
      { kind: "receipt", state: "possibly_delivered", attempts: 1, attemptedAt },
      { kind: "activation", state: "failed", attempts: 6, attemptedAt },
    ]);
    expect(markup).toContain(text.kinds.receipt);
    expect(markup).toContain(text.states.possibly_delivered);
    expect(markup).toContain(text.kinds.activation);
    expect(markup).toContain(text.states.failed);
  });

  it("رسالة سبقت الطابور: لم تُرسل، ومعها ما يفعله العميل، لا «لا تلزم»", () => {
    const markup = html([
      { kind: "activation", state: "predates_queue", attempts: 0, attemptedAt: null },
    ]);
    expect(markup).toContain("لم تُرسل: سبقت الطابور");
    expect(markup).toContain(text.predatesHint);
    expect(markup).not.toContain(text.states.skipped);
  });

  it("بلا رسائل: لا قسم", () => {
    expect(html([])).toBe("");
  });
});
