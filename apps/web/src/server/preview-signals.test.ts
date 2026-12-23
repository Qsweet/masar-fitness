import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "./env/parse-env";
import { signInKeyMissing } from "./preview-signals";

const KEY = Buffer.alloc(32, 7).toString("base64");
const LIVE = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:pass@db:5432/app",
  SITE_URL: "https://club.example.test",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("غياب ADMIN_SECRET_KEY عند الإقلاع", () => {
  it("خارج المعاينة خطأ يجب أن يراه المشغّل، ومع المفتاح أو على الجهاز نفسه لا", () => {
    expect(signInKeyMissing(parseEnv(LIVE))).toBe(true);
    expect(signInKeyMissing(parseEnv({ ...LIVE, ADMIN_SECRET_KEY: KEY }))).toBe(false);
    expect(signInKeyMissing(parseEnv({ ...LIVE, SITE_URL: "http://127.0.0.1:3100" }))).toBe(false);
  });

  it("سطر error واحد يسمّي المتغير، والخادم يقلع", async () => {
    for (const [name, value] of Object.entries(LIVE)) vi.stubEnv(name, value);
    vi.stubEnv("ADMIN_SECRET_KEY", "");
    const lines: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((line) => {
      lines.push(String(line));
      return true;
    });
    const { assertEnvAtBoot } = await import("../instrumentation-node");
    assertEnvAtBoot();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      level: "error",
      event: "auth.signing_key_missing",
      variable: "ADMIN_SECRET_KEY",
    });
    vi.stubEnv("ADMIN_SECRET_KEY", KEY);
    assertEnvAtBoot();
    expect(lines).toHaveLength(1);
  });
});
