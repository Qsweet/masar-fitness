import { describe, expect, it } from "vitest";
import { INCIDENT_KINDS } from "./incident";
import {
  INCIDENT_NOTE_MAX_LENGTH,
  INCIDENT_OUTCOMES,
  decideIncidentResolution,
  formatIncidentResolution,
  incidentClosingProblem,
  incidentHoldsMembership,
  incidentOutcomesFor,
  isIncidentOutcome,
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

const REVERSED_OUTCOMES = incidentOutcomesFor("provider_reversed");
const OTHER_KINDS = INCIDENT_KINDS.filter((kind) => kind !== "provider_reversed");
const OWN_KINDS = [
  "coupon_applied_by_provider",
  "stuck_pending",
  "capture_blocked",
  "capture_failed",
] as const;
const FOREIGN_KINDS = OTHER_KINDS.filter((kind) => !OWN_KINDS.some((own) => own === kind));

describe("decideIncidentResolution", () => {
  it.each(REVERSED_OUTCOMES)("%s: تُغلق حادثة مفتوحة على طلب بلا حق قائم", (outcome) => {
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

  it.each(REVERSED_OUTCOMES)("%s: المغلقة لا تُغلق مرة ثانية", (outcome) => {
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

  it("نوع لا نعرفه لا يُغلق، ومدة العميل يحجزها العكس وحده", () => {
    expect(decide({ kind: "unknown_kind" }, "paid_another_way")).toBe(
      "incident.kind_not_resolvable",
    );
    expect(INCIDENT_KINDS.filter(incidentHoldsMembership)).toEqual(["provider_reversed"]);
  });

  it("العكس لا يُغلق بـ«لم يُحصَّل شيء»: دفعته حُصّلت ثم عُكست", () => {
    expect(REVERSED_OUTCOMES).toEqual(["payment_confirmed", "paid_another_way", "money_returned"]);
    expect(decide({}, "no_payment")).toBe("incident.outcome_invalid");
  });
});

describe("إغلاق بقية الأنواع", () => {
  it.each(OTHER_KINDS)("%s: طلب لم يُحسم لا تُغلق حادثته بأي نتيجة", (kind) => {
    for (const outcome of INCIDENT_OUTCOMES) {
      expect(decide({ kind, orderStatus: "pending_payment", membership: null }, outcome)).toBe(
        "incident.order_not_settled",
      );
    }
    expect(incidentClosingProblem(kind, "expired")).toBeNull();
  });

  it.each(OTHER_KINDS.filter((kind) => kind !== "order_already_paid"))(
    "%s: مال محصّل على طلب لم يُدفع لا يُطوى بـ«المبلغ محصّل»",
    (kind) => {
      for (const orderStatus of ["expired", "cancelled"] as const) {
        const facts = { kind, orderStatus, membership: null };
        expect(decide(facts, "payment_confirmed")).toBe("incident.order_not_paid");
        expect(decide(facts, "money_returned")).toBe("resolve");
        expect(decide(facts, "paid_another_way")).toBe("resolve");
      }
      expect(decide({ kind, membership: null }, "payment_confirmed")).toBe("resolve");
    },
  );

  it("دفعة ثانية على طلب مدفوع: لا تُغلق إلا برجوعها، ولو كان اشتراكه قائمًا", () => {
    const membership = { stored: "active", current: "active" } as const;
    const facts = { kind: "order_already_paid", membership };
    expect(decide(facts, "money_returned")).toBe("resolve");
    for (const outcome of ["payment_confirmed", "paid_another_way", "no_payment"] as const) {
      expect(decide(facts, outcome)).toBe("incident.outcome_invalid");
    }
  });

  it("«لم يُحصَّل شيء» لما لا يُثبت وصول مال وحده", () => {
    const offered = INCIDENT_KINDS.filter((kind) =>
      incidentOutcomesFor(kind).includes("no_payment"),
    );
    expect(offered).toEqual([
      "unknown_reference",
      "stuck_pending",
      "capture_blocked",
      "capture_failed",
    ]);
    const late = { kind: "late_payment_not_payable", orderStatus: "expired" } as const;
    expect(decide({ ...late, membership: null }, "no_payment")).toBe("incident.outcome_invalid");
  });

  it.each(FOREIGN_KINDS)("%s: رجوع الدفعة الزائدة لا يمنعه اشتراك دُفع بغيرها", (kind) => {
    const facts = { kind, membership: { stored: "active", current: "active" } } as const;
    expect(decide(facts, "money_returned")).toBe("resolve");
  });

  it.each(OWN_KINDS)("%s: دفعة الطلب نفسها لا ترجع واشتراكه قائم", (kind) => {
    const facts = { kind, membership: { stored: "active", current: "active" } } as const;
    expect(decide(facts, "money_returned")).toBe("incident.membership_still_open");
    expect(decide(facts, "no_payment")).toBe(
      kind === "coupon_applied_by_provider" ? "incident.outcome_invalid" : "incident.order_is_paid",
    );
  });

  it("محاولة عالقة بلا تحصيل على طلب انتهى: «لم يُحصَّل شيء»", () => {
    const facts = { kind: "stuck_pending", orderStatus: "expired", membership: null } as const;
    expect(decide(facts, "no_payment")).toBe("resolve");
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
