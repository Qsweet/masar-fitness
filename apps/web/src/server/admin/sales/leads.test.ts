import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
const listLeadRequests = vi.fn(() => Promise.resolve([]));
const recordLeadsRead = vi.fn(() => Promise.resolve());
vi.mock("@masar/db", () => ({
  listLeadRequests,
  recordLeadsRead,
  staffActor: (id: string) => `staff:${id}`,
}));

const { leadsHref, listLeadsForStaff, parseLeadsQuery } = await import("./leads");

describe("parseLeadsQuery", () => {
  it("بلا شيء: كل الأنواع وبلا بحث", () => {
    expect(parseLeadsQuery({})).toEqual({ kind: null, code: null, trialCode: null });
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
    });
    expect(parseLeadsQuery({ code: "4567" })).toMatchObject({ code: "4567", trialCode: null });
    expect(parseLeadsQuery({ code: "MSR-DAY-4567' OR 1=1" }).trialCode).toBeNull();
  });
});

describe("leadsHref", () => {
  it("التبويب في الرابط، والكل بلا وسيط", () => {
    expect(leadsHref("/admin/sales/leads", null)).toBe("/admin/sales/leads");
    expect(leadsHref("/admin/sales/leads", "trial")).toBe("/admin/sales/leads?tab=trial");
  });
});

describe("listLeadsForStaff", () => {
  const filter = { kind: null, code: null, trialCode: null };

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
    const bad = { kind: null, code: "4567", trialCode: null };
    expect(await listLeadsForStaff(sales, bad, new Date())).toEqual([]);
    expect(listLeadRequests).not.toHaveBeenCalled();
    expect(recordLeadsRead).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ clubId: "club-1", actor: "staff:s2", count: 0 }),
    );
  });
});
