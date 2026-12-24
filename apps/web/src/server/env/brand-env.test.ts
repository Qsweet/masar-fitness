import { describe, expect, it } from "vitest";
import { InvalidEnvError, parseEnv } from "./parse-env";

/** مضيفا العلامتين عند الإقلاع (القرار 144): إعداد ناقص أو خاطئ في الإنتاج يرفض الإقلاع. */
const live = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:pass@db.internal:5432/masar",
  SITE_URL: "https://club.mastersway.co",
  ONLINE_ENABLED: "yes",
  YALLA_START_DOMAIN: "start.mastersway.co",
};
const local = { ...live, SITE_URL: "http://127.0.0.1:3100" };
const UNOWNED = ["masar", "alabtal", ".com"].join("");

function problemsOf(raw: Record<string, string | undefined>): readonly string[] {
  try {
    parseEnv(raw);
  } catch (error) {
    if (error instanceof InvalidEnvError) return error.problems;
    throw error;
  }
  return [];
}

describe("مضيف يلا ستارت", () => {
  it("يقبل اسم النطاق ويوحّد حروفه", () => {
    const env = parseEnv({ ...live, YALLA_START_DOMAIN: " Start.MastersWay.co " });
    expect(env.YALLA_START_DOMAIN).toBe("start.mastersway.co");
  });

  it("غيابه في الإنتاج العام مع يلا ستارت مفعّلة يرفض الإقلاع", () => {
    for (const YALLA_START_DOMAIN of [undefined, "", "  "]) {
      expect(problemsOf({ ...live, YALLA_START_DOMAIN })).toEqual([
        "YALLA_START_DOMAIN: is required in production when ONLINE_ENABLED=yes (host name only)",
      ]);
    }
  });

  it("غيابه مقبول: يلا ستارت مغلقة، أو عنوان الجهاز، أو التطوير", () => {
    const missing = { YALLA_START_DOMAIN: undefined };
    expect(problemsOf({ ...live, ...missing, ONLINE_ENABLED: "" })).toEqual([]);
    expect(problemsOf({ ...local, ...missing })).toEqual([]);
    expect(problemsOf({ ...live, ...missing, NODE_ENV: "development" })).toEqual([]);
  });

  it.each([
    "https://start.mastersway.co",
    "start.mastersway.co:443",
    "start.mastersway.co/x",
    "start",
  ])("يرفض %s: اسم نطاق فقط", (YALLA_START_DOMAIN) => {
    expect(problemsOf({ ...live, YALLA_START_DOMAIN })).toEqual([
      "YALLA_START_DOMAIN: must be a host name only, without a scheme, port or path",
    ]);
  });

  it.each(["club.mastersway.co", "www.club.mastersway.co"])(
    "يرفض مضيف النادي نفسه: %s",
    (YALLA_START_DOMAIN) => {
      expect(problemsOf({ ...live, YALLA_START_DOMAIN })).toEqual([
        "YALLA_START_DOMAIN: must differ from the SITE_URL host: each brand has its own host",
      ]);
    },
  );

  it("يرفض نطاق المثال في الإنتاج العام ويقبله محليًا", () => {
    for (const YALLA_START_DOMAIN of ["start.example.com", "yalla.localhost", "yalla.test"]) {
      expect(problemsOf({ ...live, YALLA_START_DOMAIN })).toEqual([
        "YALLA_START_DOMAIN: is a placeholder domain, not a public host",
      ]);
      expect(problemsOf({ ...local, YALLA_START_DOMAIN })).toEqual([]);
    }
  });

  it("النطاق غير المملوك مرفوض في المتغيرين وفي كل بيئة، بلا طباعة قيمته", () => {
    const problems = problemsOf({
      ...{ ...live, NODE_ENV: "development" },
      SITE_URL: `https://${UNOWNED}`,
      YALLA_START_DOMAIN: `start.${UNOWNED}`,
    });
    expect(problems).toEqual([
      "SITE_URL: is a domain the club does not own",
      "YALLA_START_DOMAIN: is a domain the club does not own",
    ]);
    expect(problems.join()).not.toContain(UNOWNED);
  });
});
