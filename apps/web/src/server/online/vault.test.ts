import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  digestToken,
  protect,
  randomToken,
  reveal,
  revealText,
  sealText,
  supportCasePurpose,
} from "./vault";

const TEST_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

beforeEach(() => {
  vi.stubEnv("ONLINE_DATA_KEY", TEST_KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("online/vault (AES-256-GCM + AAD + SHA-256)", () => {
  it("يولّد رموزًا عشوائية بطول 43 محرفًا وبصمة SHA-256 ثابتة", () => {
    const a = randomToken();
    const b = randomToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    expect(digestToken(a)).toHaveLength(64);
    expect(digestToken(a)).toBe(digestToken(a));
  });

  it("يشفّر ويفك تشفير الكائنات ويرفض أي عبث بـ AAD أو الحمولة", () => {
    const sealed = protect({ weightKg: 78.5 }, "measure:order-1");
    expect(reveal(sealed, "measure:order-1")).toEqual({ weightKg: 78.5 });
    expect(() => reveal(sealed, "measure:order-2")).toThrow();
    expect(() => reveal("short", "measure:order-1")).toThrow("Malformed encrypted payload");
  });

  it("يشفّر نصوص تذاكر الدعم ببادئة enc:v1: مع توافق خلفي للنصوص القديمة", () => {
    const purpose = supportCasePurpose("order-123");
    const sealed = sealText("أشعر بشد خفيف في الكتف", purpose);
    expect(sealed.startsWith("enc:v1:")).toBe(true);
    expect(sealed).not.toContain("الكتف");
    expect(revealText(sealed, purpose)).toBe("أشعر بشد خفيف في الكتف");
    expect(revealText("نص قديم غير مشفّر", purpose)).toBe("نص قديم غير مشفّر");
  });

  it("يعيد نصًا فارغًا ويسجّل تحذيرًا منقّحًا عند فشل فك تشفير enc:v1:", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const sealed = sealText("رسالة خاصة", supportCasePurpose("order-1"));
    expect(revealText(sealed, supportCasePurpose("order-2"))).toBe("");
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(stderr.mock.calls)).not.toContain("رسالة خاصة");
  });
});
