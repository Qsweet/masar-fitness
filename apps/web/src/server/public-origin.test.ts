import type * as MasarDb from "@masar/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** أصل الروابط لكل علامة، وحارس كوكيات النادي على مضيف يلا ستارت (القرار 144). */
const CLUB = "https://club.example";
const YALLA = "https://yalla.example";
const env = {
  SITE_URL: CLUB,
  YALLA_START_DOMAIN: "yalla.example" as string | null,
  SITE_INDEXABLE: true,
  ADMIN_SECRET_KEY: new Uint8Array(32) as Uint8Array | null,
};
let request: Record<string, string> = {};
const written: string[] = [];

vi.mock("./env", () => ({ getEnv: () => env }));
vi.mock("@/server/env", () => ({ getEnv: () => env }));
const customer = { customerId: "c", clubId: "k", phoneE164: "+966500000000" };
const enrollment = {
  orderId: "o",
  freeze: null,
  grantedAt: null,
  expiresAt: null,
  periodRefund: null,
  renewals: [],
  offer: { content: {}, accessDays: 42 },
  item: { nameAr: "برنامج" },
  order: { reference: "R", status: "fulfilled" },
};
const authProof = {
  findFirst: vi.fn(() => Promise.resolve<unknown>({ enrollment, consumedAt: null })),
  create: vi.fn(() => Promise.resolve({})),
};
// معاملة إصدار الجلسة: لا إثبات بريد على الاشتراك
const tx = {
  $queryRaw: () => Promise.resolve([]),
  digitalAuthProof: { ...authProof, findFirst: () => Promise.resolve(null) },
  digitalEnrollment: { findFirst: () => Promise.resolve(null) },
};
const db = {
  $transaction: (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  partner: { findUnique: () => Promise.resolve({ active: true }) },
  // صف جلسة الشريك الحي (القرار 147)
  partnerSession: { findFirst: () => Promise.resolve({ id: "ps" }) },
  customer: { findUnique: () => Promise.resolve(customer) },
  digitalAuthProof: authProof,
};
vi.mock("@masar/db", async (original) => ({
  ...(await original<typeof MasarDb>()),
  readCustomerSession: () => Promise.resolve(customer),
}));
vi.mock("./db", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers(request)),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = name.includes("partner") ? partnerToken : "a".repeat(43);
        return { value };
      },
      set: (name: string, _value: string, options: object) => {
        written.push(name);
        expect(options).not.toHaveProperty("domain");
      },
    }),
}));

const { issuePartnerSessionToken } = await import("./partner/session-token");
const partner = { id: "p", slug: "s", nameAr: "ش", nameEn: "P", sessionId: "ps" };
const partnerToken = issuePartnerSessionToken(partner, new Uint8Array(32), Date.now());
const origin = await import("./public-origin");
const { readSessionToken, writeSessionCookie } = await import("./admin/cookie");
const { readAuthenticatedCustomer, setCustomerSessionCookie } = await import("./account/session");
const { readPartnerSessionCookie, setPartnerSessionCookie } = await import("./partner/session");
const { currentEnrollment, issueSessionForOrder } = await import("./online/auth");
const { default: robots } = await import("@/app/robots");
const { buildOnlineJsonLdGraph, buildOnlineMetadata } = await import("./online/seo-geo");

beforeEach(() => {
  env.SITE_URL = CLUB;
  env.YALLA_START_DOMAIN = "yalla.example";
  request = { host: "yalla.example" };
  written.length = 0;
});

describe("أصل كل علامة", () => {
  it("من الإعداد وحده، أيًّا كان مضيف الطلب", () => {
    request = { host: "evil.test", "x-forwarded-host": "evil.test" };
    expect(origin.clubOrigin()).toBe(CLUB);
    expect(origin.yallaOrigin()).toBe(YALLA);
    expect(origin.yallaHomeUrl()).toBe(`${YALLA}/`);
  });

  it("بلا مضيف مستقل: كلها على SITE_URL", async () => {
    env.YALLA_START_DOMAIN = null;
    expect(origin.yallaOrigin()).toBe(CLUB);
    expect(origin.yallaHomeUrl()).toBe(`${CLUB}/online`);
    expect(await origin.journeyOrigin()).toBe(CLUB);
    expect(await origin.isYallaRequest()).toBe(false);
  });

  it.each([
    ["yalla.example", YALLA],
    ["yalla.example:443", YALLA],
    ["club.example", CLUB],
    ["evil.test", YALLA],
    ["club.example.evil.test", YALLA],
    ["club.example, evil.test", YALLA],
  ])("عودة الدفع لطلب وصل على %s ⇒ %s", async (host, expected) => {
    request = { host, "x-forwarded-host": "evil.test" };
    expect(await origin.journeyOrigin()).toBe(expected);
  });
});

describe("كوكيات النادي", () => {
  const writers = {
    الموظف: () => writeSessionCookie("token", new Date()),
    "العضو ومحفظته": () => setCustomerSessionCookie("token", new Date()),
    الشريك: () => setPartnerSessionCookie(partner),
  };

  it.each(Object.entries(writers))("كوكي %s لا تُكتب على مضيف يلا ستارت", async (_name, write) => {
    for (const host of ["yalla.example", "www.yalla.example", "www.club.example", "evil.test"]) {
      request = { host };
      await expect(write()).rejects.toThrow("session.wrong_brand_host");
    }
    expect(written).toEqual([]);
  });

  it.each(Object.entries(writers))(
    "وكوكي %s تُكتب على مضيف النادي بلا Domain",
    async (_n, write) => {
      request = { host: "club.example" };
      await write();
      expect(written).toHaveLength(1);
    },
  );
});

describe("قراءة الجلسات بحسب المضيف", () => {
  const clubReads = {
    الموظف: () => readSessionToken(),
    العضو: () => readAuthenticatedCustomer(),
    الشريك: () => readPartnerSessionCookie(),
  };

  it.each(Object.entries(clubReads))(
    "كوكي %s صحيحة تُقبل على مضيف النادي وحده",
    async (_n, read) => {
      for (const host of ["yalla.example", "www.yalla.example", "evil.test", "127.0.0.1:3000"]) {
        request = { host };
        expect(await read()).toBeNull();
      }
      request = { host: "club.example" };
      expect(await read()).not.toBeNull();
    },
  );

  it("جلسة يلا ستارت تُقبل وتُكتب على مضيفها وحده", async () => {
    for (const host of ["club.example", "www.yalla.example", "evil.test"]) {
      request = { host };
      expect(await currentEnrollment()).toBeNull();
      await expect(issueSessionForOrder("o")).rejects.toThrow("session.wrong_brand_host");
    }
    request = { host: "yalla.example" };
    expect(await currentEnrollment()).toMatchObject({ orderId: "o" });
    await issueSessionForOrder("o");
    expect(written).toHaveLength(1);
  });

  it("بلا مضيف مستقل: كلها على مضيف النادي", async () => {
    env.YALLA_START_DOMAIN = null;
    request = { host: "club.example" };
    expect(await currentEnrollment()).not.toBeNull();
    expect(await readSessionToken()).not.toBeNull();
  });

  it.each(["localhost:3000", "192.168.1.5:3000", "preview.example"])(
    "تطوير أو معاينة على عنوان الجهاز: %s مقبول",
    async (host) => {
      env.SITE_URL = "http://127.0.0.1:3000";
      env.YALLA_START_DOMAIN = null;
      request = { host };
      expect(await readSessionToken()).not.toBeNull();
      expect(await currentEnrollment()).not.toBeNull();
      await setCustomerSessionCookie("token", new Date());
      expect(written).toHaveLength(1);
    },
  );
});

describe("الزحف والبيانات المنظَّمة لكل مضيف", () => {
  it("robots.txt يشير إلى خريطة مضيفه، ولا يذكر اللوحة على مضيف يلا ستارت", async () => {
    const yalla = await robots();
    expect(yalla.sitemap).toBe(`${YALLA}/sitemap.xml`);
    expect(JSON.stringify(yalla)).not.toContain("admin");
    request = { host: "club.example" };
    const club = await robots();
    expect(club.sitemap).toBe(`${CLUB}/sitemap.xml`);
    expect(JSON.stringify(club)).toContain("/admin");
  });

  it("canonical والبيانات المنظَّمة على مضيف يلا ستارت بلا مسار تنقل عبر المضيفين", () => {
    expect(buildOnlineMetadata("store", CLUB).alternates?.canonical).toBe(`${YALLA}/`);
    expect(JSON.stringify(buildOnlineJsonLdGraph(CLUB))).not.toContain(CLUB);
    env.YALLA_START_DOMAIN = null;
    expect(buildOnlineMetadata("store", CLUB).alternates?.canonical).toBe(`${CLUB}/online`);
    expect(JSON.stringify(buildOnlineJsonLdGraph(CLUB))).toContain("BreadcrumbList");
  });
});
