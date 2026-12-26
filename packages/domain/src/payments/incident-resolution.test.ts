import { describe, expect, it } from "vitest";
import { INCIDENT_KINDS } from "./incident";
import {
  INCIDENT_NOTE_MAX_LENGTH,
  INCIDENT_OUTCOMES,
  decideIncidentResolution,
  formatIncidentResolution,
  isIncidentOutcome,
  isResolvableIncident,
  parseIncidentNote,
  parseIncidentResolution,
  type IncidentOutcome,
  type IncidentResolutionFacts,
} from "./incident-resolution";

const FACTS: IncidentResolutionFacts = {
  kind: "provider_reversed",
  resolved: false,
  orderStatus: "fulfilled",
  membership: { stored: "expired", current: "expired" },
  digitalAccessOpen: false,
  serviceEntitlementOpen: false,
};

function decide(overrides: Partial<IncidentResolutionFacts>, outcome: IncidentOutcome): string {
  const decision = decideIncidentResolution({ ...FACTS, ...overrides }, outcome);
  return decision.ok ? decision.value : decision.error.reason;
}

describe("decideIncidentResolution", () => {
  it.each(INCIDENT_OUTCOMES)("%s: تُغلق حادثة مفتوحة على طلب بلا حق قائم", (outcome) => {
    for (const current of ["expired", "cancelled"] as const) {
      expect(decide({ membership: { stored: "active", current } }, outcome)).toBe("resolve");
    }
    expect(decide({ membership: null }, outcome)).toBe("resolve");
  });

  it.each(["active", "frozen"] as const)(
    "اشتراك %s: «رجع المال» مرفوضة لأن أيامه تنتقل إلى التجديد، والأخريان مقبولتان",
    (current) => {
      const facts = { membership: { stored: current, current } };
      expect(decide(facts, "money_returned")).toBe("incident.membership_still_open");
      expect(decide(facts, "payment_confirmed")).toBe("resolve");
      expect(decide(facts, "paid_another_way")).toBe("resolve");
    },
  );

  it("مكتوب منتهيًا وعاد ساريًا بعد استرداد تجديده: الحالة الفعلية هي الحكم", () => {
    const facts = { membership: { stored: "expired", current: "active" } } as const;
    expect(decide(facts, "money_returned")).toBe("incident.membership_still_open");
  });

  it("وصول يلا ستارت مفتوح: «رجع المال» مرفوضة، والأخريان مقبولتان", () => {
    const facts = { membership: null, digitalAccessOpen: true };
    expect(decide(facts, "money_returned")).toBe("incident.digital_access_open");
    expect(decide(facts, "payment_confirmed")).toBe("resolve");
    expect(decide(facts, "paid_another_way")).toBe("resolve");
  });

  it("حق خدمة سارٍ: «رجع المال» مرفوضة حتى يُغلق الحق، والأخريان مقبولتان", () => {
    const facts = { membership: null, serviceEntitlementOpen: true };
    expect(decide(facts, "money_returned")).toBe("incident.service_entitlement_open");
    expect(decide(facts, "payment_confirmed")).toBe("resolve");
    expect(decide(facts, "paid_another_way")).toBe("resolve");
  });

  it.each(INCIDENT_OUTCOMES)("%s: المغلقة لا تُغلق مرة ثانية", (outcome) => {
    expect(decide({ resolved: true }, outcome)).toBe("incident.already_resolved");
  });

  it("«رجع المال» مرفوضة لاشتراك مجدول، والنتيجتان الأخريان تحررانه", () => {
    const scheduled = { membership: { stored: "scheduled", current: "scheduled" } } as const;
    for (const current of ["scheduled", "active", "expired"] as const) {
      const facts = { membership: { stored: "scheduled", current } } as const;
      expect(decide(facts, "money_returned")).toBe("incident.would_start_membership");
    }
    expect(decide(scheduled, "payment_confirmed")).toBe("resolve");
    expect(decide(scheduled, "paid_another_way")).toBe("resolve");
  });

  it("طلب مسترد كاملًا: لا اشتراك يتحرر، فـ«رجع المال» مقبولة", () => {
    const membership = { stored: "scheduled", current: "cancelled" } as const;
    const refunded = { membership, orderStatus: "refunded" } as const;
    expect(decide(refunded, "money_returned")).toBe("resolve");
    const partial = { ...refunded, orderStatus: "partially_refunded" } as const;
    expect(decide(partial, "money_returned")).toBe("incident.would_start_membership");
  });

  it("نوع واحد يُغلق من اللوحة", () => {
    expect(INCIDENT_KINDS.filter(isResolvableIncident)).toEqual(["provider_reversed"]);
    expect(decide({ kind: "amount_mismatch" }, "payment_confirmed")).toBe(
      "incident.kind_not_resolvable",
    );
  });
});

describe("النتيجة والملاحظة", () => {
  it("قائمة مغلقة", () => {
    expect(isIncidentOutcome("money_returned")).toBe(true);
    for (const value of ["", "refund", "MONEY_RETURNED", "constructor", null, 1]) {
      expect(isIncidentOutcome(value)).toBe(false);
    }
  });

  it("المحفوظ يُقرأ كما كُتب، ولو في الملاحظة نقطتان", () => {
    const written = { outcome: "paid_another_way", note: "سند 12: نقدًا" } as const;
    expect(parseIncidentResolution(formatIncidentResolution(written))).toEqual(written);
  });

  it("نص لم تكتبه اللوحة لا يُقرأ نتيجة", () => {
    for (const text of ["test", "", "refund: x", "payment_confirmed"]) {
      expect(parseIncidentResolution(text)).toBeUndefined();
    }
  });

  it("الملاحظة إلزامية وبحدّين", () => {
    const reason = (raw: string) => {
      const note = parseIncidentNote(raw);
      return note.ok ? note.value : note.error.reason;
    };
    expect(reason("  \n ")).toBe("incident.note_required");
    expect(reason("ok")).toBe("incident.note_required");
    expect(reason("  راجعت لوحة المزوّد ")).toBe("راجعت لوحة المزوّد");
    expect(reason("سطر أول\r\nسطر ثانٍ")).toBe("سطر أول\nسطر ثانٍ");
    for (const code of [0x00, 0x07, 0x1b, 0x7f, 0x9f]) {
      expect(reason(`سند ${String.fromCharCode(code)} 12`)).toBe("incident.note_control_chars");
    }
    expect(reason("x".repeat(INCIDENT_NOTE_MAX_LENGTH))).toHaveLength(INCIDENT_NOTE_MAX_LENGTH);
    expect(reason("x".repeat(INCIDENT_NOTE_MAX_LENGTH + 1))).toBe("incident.note_too_long");
  });
});
