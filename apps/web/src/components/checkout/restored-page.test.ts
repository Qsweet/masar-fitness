import { describe, expect, it, vi } from "vitest";
import { reloadWhenRestored } from "./restored-page";

function pageShow(persisted: boolean): Event {
  return Object.assign(new Event("pageshow"), { persisted });
}

describe("صفحة الشراء العائدة من ذاكرة الرجوع", () => {
  it("pageshow بـpersisted ⇒ تحميل جديد، فلا يبقى زر الدفع معطَّلًا", () => {
    const target = new EventTarget();
    const reload = vi.fn();
    reloadWhenRestored(target, reload);
    target.dispatchEvent(pageShow(true));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("تحميل عادي (persisted=false) لا يعيد التحميل، فلا حلقة", () => {
    const target = new EventTarget();
    const reload = vi.fn();
    reloadWhenRestored(target, reload);
    target.dispatchEvent(pageShow(false));
    target.dispatchEvent(new Event("pageshow"));
    expect(reload).not.toHaveBeenCalled();
  });

  it("بعد الإلغاء لا يستمع", () => {
    const target = new EventTarget();
    const reload = vi.fn();
    reloadWhenRestored(target, reload)();
    target.dispatchEvent(pageShow(true));
    expect(reload).not.toHaveBeenCalled();
  });
});
