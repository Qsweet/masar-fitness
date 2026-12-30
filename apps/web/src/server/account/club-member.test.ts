import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
const readClubMember = vi.fn<() => Promise<unknown>>();
const recordClubMember = vi.fn(() => Promise.resolve());
vi.mock("@masar/db", () => ({ readClubMember, recordClubMember }));
const askClubMember = vi.fn<() => Promise<unknown>>();
vi.mock("@/server/crm/member-link", () => ({ askClubMember }));

const { refreshClubMember, resetClubMemberPause } = await import("./club-member");

const WHO = { customerId: "customer", phoneE164: "+966550123456" };
const NOW = new Date("2026-12-30T09:00:00Z");
const UNTIL = { year: 2027, month: 3, day: 1 };
const HOUR_MS = 3_600_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

beforeEach(() => {
  vi.clearAllMocks();
  resetClubMemberPause();
});

describe("refreshClubMember", () => {
  it("جواب حديث يُعتمد بلا سؤال، والقديم يُسأل عنه ويُحفظ", async () => {
    readClubMember.mockResolvedValueOnce({ until: UNTIL, checkedAt: ago(1000) });
    expect(await refreshClubMember(WHO, NOW)).toEqual({ kind: "member", until: UNTIL });
    expect(askClubMember).not.toHaveBeenCalled();
    readClubMember.mockResolvedValueOnce({ until: UNTIL, checkedAt: ago(HOUR_MS) });
    askClubMember.mockResolvedValueOnce({ kind: "answered", until: null });
    expect(await refreshClubMember(WHO, NOW)).toEqual({ kind: "not_member" });
    expect(recordClubMember).toHaveBeenCalledWith({}, "customer", null, NOW);
  });

  it("تعذّر السؤال: لا يُقال «غير مشترك»، ولا يُسأل ثانية فورًا، ويبقى الجواب السابق", async () => {
    readClubMember.mockResolvedValue({ until: null, checkedAt: null });
    askClubMember.mockResolvedValue({ kind: "unavailable" });
    expect(await refreshClubMember(WHO, NOW)).toEqual({ kind: "unknown" });
    expect(await refreshClubMember(WHO, NOW)).toEqual({ kind: "unknown" });
    expect(askClubMember).toHaveBeenCalledTimes(1);
    readClubMember.mockResolvedValue({ until: UNTIL, checkedAt: ago(HOUR_MS) });
    expect(await refreshClubMember(WHO, NOW)).toEqual({ kind: "member", until: UNTIL });
    expect(recordClubMember).not.toHaveBeenCalled();
  });
});
