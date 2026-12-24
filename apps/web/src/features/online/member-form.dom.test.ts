// @vitest-environment jsdom
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { alertText, button, cleanUp, press, show, uncaught } from "@/test/dom-kit";
import { Notice } from "./frame";
import { MemberForm } from "./member-form";

/** EA-064: إرسال لم يصل لا يمحو ما كتبه المشترك ولا يمر بصمت. */
const action = vi.fn<(form: FormData) => Promise<void>>();

const fields = h(
  "div",
  null,
  h("input", { name: "weight" }),
  h("button", { name: "intent", value: "exit" }, "أرسل"),
);
const open = () => show(h(MemberForm, { action, children: fields }));

beforeEach(() => {
  action.mockReset();
});
afterEach(cleanUp);

it("الشبكة منقطعة: القيمة باقية مع تنبيه، والإرسال التالي يصل مرة واحدة بالقيم نفسها", async () => {
  action.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(undefined);
  const box = await open();
  const input = box.querySelector("input");
  if (!input) throw new Error("fixture");
  input.value = "78.5";
  await press(button(box, "أرسل"));
  expect(alertText(box)).toBe(t.unavailable);
  expect(input.value).toBe("78.5");
  expect(uncaught).toEqual([]);
  await press(button(box, "أرسل"));
  expect(alertText(box)).toBeNull();
  expect(action).toHaveBeenCalledTimes(2);
  const sent = action.mock.calls[1]?.[0];
  expect(sent && [...sent.entries()]).toEqual([
    ["weight", "78.5"],
    ["intent", "exit"],
  ]);
});

it("إعادة التوجيه من الخادم ليست إخفاقًا: يكملها Next", async () => {
  const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
    digest: "NEXT_REDIRECT;push;/online/week?notice=saved;303;",
  });
  action.mockRejectedValueOnce(redirect);
  const box = await open();
  await expect(press(button(box, "أرسل"))).rejects.toBe(redirect);
  expect(alertText(box)).toBeNull();
});

it("تنبيه الإخفاق بعد إعادة التوجيه يُعلَن فورًا، والتأكيد بهدوء", () => {
  const role = (value: string) =>
    /role="(\w+)"/u.exec(renderToStaticMarkup(h(Notice, { value })))?.[1];
  for (const value of ["unavailable", "conflict", "failed", "service_off"]) {
    expect(role(value)).toBe("alert");
  }
  for (const value of ["saved", "frozen", "resumed", "sent"]) expect(role(value)).toBe("status");
});
