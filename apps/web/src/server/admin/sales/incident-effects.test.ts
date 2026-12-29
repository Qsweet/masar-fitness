import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { incidentEffects, type ClosingFacts } from "./incident-effects";

/** ما يقال للموظف قبل إغلاق الحادثة يطابق ما يفعله الإغلاق بهذا الطلب. */
const text = getAdminDictionary().sales.orders.incident;
const REVERSED = "provider_reversed";
const OPEN = { kind: REVERSED, resolvedAt: null };

interface Facts {
  readonly membership?: object | null;
  readonly digital?: object | null;
  readonly incidents?: readonly object[];
  readonly status?: string;
}

function effects({ membership = null, digital = null, incidents = [OPEN], status }: Facts) {
  const order = { effectiveStatus: status ?? "fulfilled", timeZone: "Asia/Riyadh" };
  return incidentEffects({ membership, digital, incidents, order } as ClosingFacts, text, REVERSED);
}

const held = (release: object) => ({ status: "active", release, renewal: null, daysMoved: false });

describe("incidentEffects", () => {
  it("مجدول حان دوره: مدته تبدأ بالإغلاق نفسه", () => {
    const membership = held({ startsNow: true, shown: null });
    expect(effects({ membership })).toEqual([text.membership.startsNow]);
  });

  it("ظهر ساريًا قبل الإغلاق: الحقيقة بتاريخيها", () => {
    const shown = {
      from: { year: 2026, month: 7, day: 16 },
      to: { year: 2026, month: 8, day: 15 },
    };
    const line = effects({ membership: held({ startsNow: true, shown }) })[1];
    expect(line).toBe(fill(text.shown, { from: "16 يوليو 2026", to: "15 أغسطس 2026" }));
  });

  it("لم يحن دوره، أو عليه حادثة أخرى: لا يقال إن المدة تبدأ", () => {
    const waiting = held({ startsNow: false, shown: null });
    expect(effects({ membership: waiting })[0]).toBe(text.membership.waits);
    const due = held({ startsNow: true, shown: null });
    expect(effects({ membership: due, incidents: [OPEN, OPEN] })[0]).toBe(
      text.membership.otherIncident,
    );
    const closed = { ...OPEN, resolvedAt: new Date() };
    const other = { ...OPEN, kind: "amount_mismatch" };
    expect(effects({ membership: due, incidents: [OPEN, closed, other] })[0]).toBe(
      text.membership.startsNow,
    );
  });

  it("نوع غير العكس: لا يقال إن مدة تبدأ أو تتغير", () => {
    const facts = { membership: held({ startsNow: true, shown: null }), digital: null };
    const order = { effectiveStatus: "expired", timeZone: "Asia/Riyadh" };
    const detail = { ...facts, incidents: [OPEN], order } as unknown as ClosingFacts;
    expect(incidentEffects(detail, text, "stuck_pending")).toEqual([text.rightsUnchanged]);
  });

  it("القائم والمنتهي", () => {
    for (const status of ["active", "frozen"]) {
      const lines = effects({
        membership: { status, release: null, renewal: null, daysMoved: false },
      });
      expect(lines).toEqual([text.membership.current]);
    }
    for (const status of ["expired", "cancelled"]) {
      const lines = effects({
        membership: { status, release: null, renewal: null, daysMoved: false },
      });
      expect(lines).toEqual([text.membership.ended]);
    }
  });

  it("منتهٍ وبعده تجديد: يبدأ أو ينتظر، وبأول يوم ظهر فيه", () => {
    const ended = { status: "expired", release: null, daysMoved: false };
    const waits = { ...ended, renewal: { startsNow: false, shownFrom: null } };
    expect(effects({ membership: waits })).toEqual([text.membership.ended, text.renewal.waits]);
    const shownFrom = { year: 2026, month: 7, day: 16 };
    const due = { ...ended, renewal: { startsNow: true, shownFrom } };
    expect(effects({ membership: due })).toEqual([
      text.membership.ended,
      text.renewal.startsNow,
      fill(text.renewal.shown, { from: "16 يوليو 2026" }),
    ]);
  });

  it("أغلقه تجديد وأيامه فيه: يقال إن «رجع المال» لا تسحبها", () => {
    const membership = { status: "expired", release: null, renewal: null, daysMoved: true };
    expect(effects({ membership })).toEqual([text.membership.moved]);
  });

  it("يلا ستارت: الوصول حتى آخر يوم داخله، ولا يقال «بلا اشتراك»", () => {
    const digital = { open: true, endsAt: new Date("2026-07-26T21:00:00Z") };
    expect(effects({ digital })).toEqual([fill(text.digitalOpen, { date: "26 يوليو 2026" })]);
    const ended = { ...digital, open: false };
    expect(effects({ digital: ended })).toEqual([text.digitalClosed]);
    expect(effects({})).toEqual([text.noRights]);
  });

  it("بانتظار الدفع: الدفع اليدوي يُسجَّل قبل الإغلاق", () => {
    expect(effects({ status: "pending_payment" })).toEqual([text.noRights, text.unpaid]);
    expect(effects({ status: "expired" })).toEqual([text.noRights]);
  });
});
