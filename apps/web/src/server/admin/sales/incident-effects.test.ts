import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { incidentEffects, type ClosingFacts } from "./incident-effects";

/** ما يقال للموظف قبل إغلاق الحادثة يطابق ما يفعله الإغلاق بهذا الطلب. */
const text = getAdminDictionary().sales.orders.incident;
const OPEN = { kind: "provider_reversed", resolvedAt: null };

interface Facts {
  readonly membership?: object | null;
  readonly digital?: object | null;
  readonly incidents?: readonly object[];
  readonly status?: string;
}

function effects({ membership = null, digital = null, incidents = [OPEN], status }: Facts) {
  const order = { effectiveStatus: status ?? "fulfilled", timeZone: "Asia/Riyadh" };
  return incidentEffects({ membership, digital, incidents, order } as ClosingFacts, text);
}

const held = (release: object) => ({ status: "active", release });

describe("incidentEffects", () => {
  it("مجدول حان دوره: مدته تبدأ بالإغلاق نفسه", () => {
    const membership = held({ startsNow: true, shown: null });
    expect(effects({ membership })).toEqual([text.membership.startsNow, text.queued]);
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

  it("القائم والمنتهي", () => {
    for (const status of ["active", "frozen"]) {
      const lines = effects({ membership: { status, release: null } });
      expect(lines).toEqual([text.membership.current, text.queued]);
    }
    for (const status of ["expired", "cancelled"]) {
      const lines = effects({ membership: { status, release: null } });
      expect(lines).toEqual([text.membership.ended]);
    }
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
