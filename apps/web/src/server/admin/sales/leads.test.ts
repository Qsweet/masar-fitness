import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
vi.mock("@/server/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const listLeadRequests = vi.fn(
  (db: unknown, query: unknown): Promise<{ rows: unknown[]; total: number }> =>
    Promise.resolve({ rows: [db, query].slice(2), total: 0 }),
);
const recordLeadsRead = vi.fn(() => Promise.resolve());
const revealLeadMobile = vi.fn(() => Promise.resolve({ ok: true, value: "+966551234567" }));
vi.mock("@masar/db", () => ({
  listLeadRequests,
  recordLeadsRead,
  revealLeadMobile,
  staffActor: (id: string) => `staff:${id}`,
}));
const allowPhoneReveal = vi.fn(() => true);
vi.mock("../throttle", () => ({ allowPhoneReveal }));

const { leadsHref, listLeadsForStaff, parseLeadsQuery, revealLeadPhone } = await import("./leads");

describe("parseLeadsQuery", () => {
  it("بلا شيء: كل الأنواع وبلا بحث", () => {
    expect(parseLeadsQuery({})).toEqual({ kind: null, code: null, trialCode: null, page: 1 });
  });

  it("التبويب من القائمة المغلقة وحدها", () => {
    expect(parseLeadsQuery({ tab: "trial" }).kind).toBe("trial");
    expect(parseLeadsQuery({ tab: "contact" }).kind).toBe("contact");
    expect(parseLeadsQuery({ tab: "orders" }).kind).toBeNull();
    expect(parseLeadsQuery({ tab: ["trial", "contact"] }).kind).toBeNull();
  });

  it("الرمز يُوحَّد بحروف كبيرة، والصيغة الخاطئة لا تصل إلى الاستعلام", () => {
    expect(parseLeadsQuery({ code: " msr-day-4567 " })).toEqual({
      kind: null,
      code: "MSR-DAY-4567",
      trialCode: "MSR-DAY-4567",
      page: 1,
    });
    expect(parseLeadsQuery({ code: "4567" })).toMatchObject({ code: "4567", trialCode: null });
    expect(parseLeadsQuery({ code: "MSR-DAY-4567' OR 1=1" }).trialCode).toBeNull();
  });
});

describe("الصفحات", () => {
  it("رقم الصفحة من الرابط، وما ليس رقمًا موجبًا صفحة أولى", () => {
    expect(parseLeadsQuery({ page: "3" }).page).toBe(3);
    for (const page of ["0", "-1", "abc", "1e3", "99999", ""]) {
      expect(parseLeadsQuery({ page }).page).toBe(1);
    }
  });

  it("الرابط يحمل التبويب والبحث والصفحة، والصفحة الأولى بلا وسيط", () => {
    expect(leadsHref("/l", "trial", { page: 2 })).toBe("/l?tab=trial&page=2");
    expect(leadsHref("/l", null, { code: "MSR-DAY-4567", page: 1 })).toBe("/l?code=MSR-DAY-4567");
  });

  it("الصفحة الثالثة تتخطى صفحتين", async () => {
    const sales = { staff: { id: "s2", clubId: "club-1", role: "sales" } } as never;
    await listLeadsForStaff(
      sales,
      { kind: "trial", code: null, trialCode: null, page: 3 },
      new Date(),
    );
    expect(listLeadRequests).toHaveBeenLastCalledWith(expect.anything(), {
      clubId: "club-1",
      limit: 50,
      offset: 100,
      kind: "trial",
    });
    listLeadRequests.mockClear();
    recordLeadsRead.mockClear();
  });
});

describe("leadsHref", () => {
  it("التبويب في الرابط، والكل بلا وسيط", () => {
    expect(leadsHref("/admin/sales/leads", null)).toBe("/admin/sales/leads");
    expect(leadsHref("/admin/sales/leads", "trial")).toBe("/admin/sales/leads?tab=trial");
  });
});

describe("listLeadsForStaff", () => {
  const filter = { kind: null, code: null, trialCode: null, page: 1 };

  it("دور بلا `customers.read` يُرفض في طبقة البيانات قبل أي قراءة", async () => {
    const editor = { staff: { id: "s1", clubId: "club-1", role: "editor" } } as never;
    await expect(listLeadsForStaff(editor, filter, new Date())).rejects.toThrow(
      "leads.read_forbidden",
    );
    expect(listLeadRequests).not.toHaveBeenCalled();
    expect(recordLeadsRead).not.toHaveBeenCalled();
  });

  it("رمز بصيغة خاطئة: لا استعلام، ويبقى سطر القراءة", async () => {
    const sales = { staff: { id: "s2", clubId: "club-1", role: "sales" } } as never;
    const bad = { kind: null, code: "4567", trialCode: null, page: 1 };
    expect(await listLeadsForStaff(sales, bad, new Date())).toEqual({ rows: [], total: 0 });
    expect(listLeadRequests).not.toHaveBeenCalled();
    expect(recordLeadsRead).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ clubId: "club-1", actor: "staff:s2", count: 0 }),
    );
  });

  it.each(["owner", "manager", "sales"] as const)(
    "%s: الجوال مقنَّع في القائمة دائمًا، حتى لمن يملك الكشف",
    async (role) => {
      listLeadRequests.mockResolvedValueOnce({
        rows: [
          { id: "l1", mobile: "+966551234567" },
          { id: "l2", mobile: "+14155550100" },
          { id: "l3", mobile: null },
        ],
        total: 3,
      });
      const reader = { staff: { id: "s3", clubId: "club-1", role } } as never;
      const { rows } = await listLeadsForStaff(reader, filter, new Date());
      expect(rows.map((row) => row.mobile)).toEqual(["+966•••••4567", "•••••••••", null]);
    },
  );
});

describe("revealLeadPhone", () => {
  const now = new Date();

  it("يكشف بنادي الجلسة وباسم الموظف", async () => {
    const sales = { staff: { id: "s2", clubId: "club-1", role: "sales" } } as never;
    expect(await revealLeadPhone(sales, "lead-1", now)).toEqual({
      ok: true,
      value: "+966551234567",
    });
    expect(revealLeadMobile).toHaveBeenCalledWith(expect.anything(), {
      clubId: "club-1",
      leadId: "lead-1",
      actor: "staff:s2",
      now,
    });
  });

  it("بلا `customers.reveal_phone` أو فوق حد الكشف: رفض بلا قراءة", async () => {
    revealLeadMobile.mockClear();
    const editor = { staff: { id: "s1", clubId: "club-1", role: "editor" } } as never;
    expect((await revealLeadPhone(editor, "lead-1", now)).ok).toBe(false);
    allowPhoneReveal.mockReturnValueOnce(false);
    const sales = { staff: { id: "s2", clubId: "club-1", role: "sales" } } as never;
    const throttled = await revealLeadPhone(sales, "lead-1", now);
    expect(throttled.ok ? null : throttled.error.reason).toBe("customers.too_many_reveals");
    expect(revealLeadMobile).not.toHaveBeenCalled();
  });
});
