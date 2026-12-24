import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

/** عزل المضيفين في الوسيط (EA-021، EA-051، القرار 144): أي مسار يُخدَّم على أي مضيف. */
vi.mock("./server/tracking/site-config", () => ({
  siteTracking: () => Promise.resolve({ providers: [] }),
  enabledProviders: () => [],
  TRACKING_HEADER: "x-masar-tracking",
}));
vi.mock("./server/legacy-live", () => ({ legacyLiveness: () => Promise.resolve({}) }));

const CLUB = "https://club.example";
const YALLA = "https://yalla.example";
const ADMIN_KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

interface Options {
  readonly method?: string;
  readonly cookie?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

/** الطلب كما يصل خلف وسيط: العنوان الداخلي ثابت، والمضيف العام في الترويسة وحدها. */
async function visit(host: string, path: string, options: Options = {}) {
  const headers: Record<string, string> = { host, ...options.headers };
  if (options.cookie !== undefined) headers.cookie = `${options.cookie}=x`;
  const init = { method: options.method ?? "GET", headers };
  const response = await proxy(new NextRequest(`http://localhost:3000${path}`, init));
  return {
    status: response.status,
    location: response.headers.get("location"),
    rewrite: response.headers.get("x-middleware-rewrite"),
    cache: response.headers.get("cache-control"),
    csp: response.headers.get("content-security-policy") ?? "",
    admin: response.headers.get("x-middleware-request-x-masar-admin-open"),
  };
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", CLUB);
  vi.stubEnv("YALLA_START_DOMAIN", "yalla.example");
  vi.stubEnv("ADMIN_SECRET_KEY", ADMIN_KEY);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("مضيف يلا ستارت", () => {
  it.each(["/", "/en"])("الجذر %s يُخدَّم من صفحتها الأولى بلا تغيير الرابط", async (path) => {
    const home = await visit("yalla.example", path);
    expect(home.rewrite).toBe("http://localhost:3000/ar/online");
    expect(home.csp).toContain("wasm-unsafe-eval");
  });

  it.each([
    "/online",
    "/online/status",
    "/en/online/today",
    "/online/program/x",
    "/online/training.webp",
    "/media/a/b.webp",
    "/icon.png",
    "/robots.txt",
    "/sitemap.xml",
    "/llms.txt",
    "/manifest.webmanifest",
  ])("يخدّم %s", async (path) => {
    const page = await visit("yalla.example", path);
    expect(page.status).toBe(200);
    expect(page.location).toBeNull();
  });

  it.each([
    "/admin",
    "/admin/login",
    "/account",
    "/partner",
    "/store",
    "/cart",
    "/checkout/one-year",
    "/checkout/orders/token/return",
    "/memberships",
    "/en/memberships/one-year",
    "/blog/feed.xml",
    "/sitemaps/pages.xml",
    "/onlinex",
    "/admin/x.png",
  ])("لا يخدّم %s: تحويل دائم إلى النادي", async (path) => {
    const page = await visit("yalla.example", `${path}?utm_source=a`);
    expect(page.status).toBe(308);
    expect(page.location).toBe(`${CLUB}${path}?utm_source=a`);
    expect(page.admin).toBeNull();
  });

  it("رفض صورة على مضيف مجهول لا يُخزَّن (القراران 156 و160)", async () => {
    const refused = await visit("evil.test", "/online/training.webp");
    expect(refused).toMatchObject({ status: 404, cache: "private, no-store" });
  });

  it("إرسال إلى مسار نادٍ مرفوض 404، وإلى مسار يلا ستارت يمر", async () => {
    expect((await visit("yalla.example", "/admin/login", { method: "POST" })).status).toBe(404);
    expect((await visit("yalla.example", "/online/payment", { method: "POST" })).status).toBe(200);
    expect((await visit("yalla.example", "/", { method: "POST" })).rewrite).toContain("/ar/online");
  });

  it("مسار يبدأ بشرطتين لا يبدّل مضيف التحويل", async () => {
    const page = await visit("yalla.example", "//evil.test/x");
    expect(new URL(page.location ?? "").origin).toBe(CLUB);
  });

  it("الأسماء الأخرى تُحوَّل إلى المضيف المعتمد بالمسار نفسه، ومسارات النادي إلى النادي", async () => {
    for (const host of ["www.yalla.example", "yallastart.co", "www.start.mastersway.co"]) {
      expect(await visit(host, "/online/program/x?a=1")).toMatchObject({
        status: 308,
        location: `${YALLA}/online/program/x?a=1`,
      });
      expect((await visit(host, "/")).location).toBe(`${YALLA}/`);
      expect((await visit(host, "/account")).location).toBe(`${CLUB}/account`);
    }
  });
});

describe("مضيف النادي", () => {
  it("‎/online‎ إلى مضيف يلا ستارت مؤقتًا بلا تخزين، ويبقى الاستعلام", async () => {
    for (const path of ["/online", "/online/activate", "/online/program/x?gender=female"]) {
      expect(await visit("club.example", path)).toMatchObject({
        status: 307,
        location: `${YALLA}${path}`,
        cache: "private, no-store",
      });
    }
  });

  it("شراء بدأ على مضيف النادي يكمل الدفع وصفحة حالته عليه، وما عداهما على مضيف يلا ستارت", async () => {
    for (const cookie of ["__Host-masar_online_purchase", "masar_online_purchase"]) {
      for (const path of ["/online/status", "/en/online/status", "/online/payment"]) {
        expect((await visit("club.example", path, { cookie })).status).toBe(200);
      }
      const today = await visit("club.example", "/online/today", { cookie });
      expect(today).toMatchObject({ status: 307, location: `${YALLA}/online/today` });
    }
  });

  it("كوكي جلسة يلا ستارت على مضيف النادي لا تُبقي صاحبها عليه", async () => {
    for (const cookie of ["__Host-masar_online_session", "masar_online_session"]) {
      expect((await visit("club.example", "/online/today", { cookie })).status).toBe(307);
      expect((await visit("club.example", "/online/status", { cookie })).status).toBe(307);
    }
  });

  it("الإرسال وصور يلا ستارت وصفحات النادي واللوحة بلا تحويل", async () => {
    const post = await visit("club.example", "/online/program/x", { method: "POST" });
    expect(post.status).toBe(200);
    for (const path of ["/", "/online/training.webp", "/memberships", "/account", "/onlinex"]) {
      expect((await visit("club.example", path)).location).toBeNull();
    }
    expect((await visit("club.example", "/admin/login")).admin).toBe("1");
  });
});

describe("ترويسات مزوّرة وإعداد ناقص", () => {
  it.each([
    "evil.test",
    "EVIL.test:443",
    "club.example.evil.test",
    "evil-club.example",
    "10.0.0.5:3000",
    "172.18.0.4",
    "app:3000",
    "club.example, evil.test",
    "",
  ])("مضيف مجهول «%s» ⇒ 404 لكل صفحة بلا وجهة", async (host) => {
    for (const path of ["/", "/admin/login", "/account", "/online", "/robots.txt"]) {
      expect(await visit(host, path)).toMatchObject({ status: 404, location: null, admin: null });
    }
    expect((await visit(host, "/admin/login", { method: "POST" })).status).toBe(404);
  });

  it.each(["www.club.example", "WWW.Club.Example:443", "www.club.example."])(
    "اسم النادي بـwww «%s» ⇒ تحويل دائم إلى أصله بالمسار والاستعلام",
    async (host) => {
      for (const path of [
        "/",
        "/admin/login",
        "/online/status",
        "/memberships?utm_source=a&b=%2F",
      ]) {
        expect(await visit(host, path)).toMatchObject({
          status: 308,
          location: `${CLUB}${path}`,
          admin: null,
        });
      }
      const slashes = await visit(host, "//evil.test/x");
      expect(new URL(slashes.location ?? "").origin).toBe(CLUB);
      expect((await visit(host, "/admin/login", { method: "POST" })).status).toBe(404);
    },
  );

  it("نادٍ على www في SITE_URL: الاسم المجرد يُحوَّل إليه", async () => {
    vi.stubEnv("SITE_URL", "https://www.club.example");
    expect((await visit("club.example", "/account")).location).toBe(
      "https://www.club.example/account",
    );
    expect((await visit("www.club.example", "/account")).status).toBe(200);
  });

  it.each(["CLUB.example", "club.example:443", "club.example."])(
    "صيغ مضيف النادي «%s» تُخدَّم",
    async (host) => {
      expect((await visit(host, "/admin/login")).admin).toBe("1");
    },
  );

  it.each(["YALLA.example:443", "yalla.example."])("وصيغ مضيف يلا ستارت «%s»", async (host) => {
    expect((await visit(host, "/")).rewrite).toContain("/ar/online");
    expect((await visit(host, "/account")).location).toBe(`${CLUB}/account`);
  });

  it.each(["127.0.0.1:3000", "localhost:3000"])(
    "فحوص النشر من داخل الحاوية على «%s» تصل إلى الصفحة الأولى",
    async (host) => {
      expect(await visit(host, "/")).toMatchObject({ status: 200, location: null });
    },
  );

  it.each(["http://127.0.0.1:3000", "http://localhost:3000"])(
    "تطوير أو معاينة بـSITE_URL=%s: أي مضيف يُخدَّم كما كان",
    async (site) => {
      vi.stubEnv("SITE_URL", site);
      vi.stubEnv("YALLA_START_DOMAIN", "");
      for (const host of ["preview.example", "192.168.1.5:3000", "127.0.0.1:3100"]) {
        const login = await visit(host, "/admin/login");
        expect(login).toMatchObject({ status: 200, location: null, admin: "1" });
        expect((await visit(host, "/online")).status).toBe(200);
      }
    },
  );

  it("الواجهات خارج الوسيط فلا يبلغها فحص المضيف", () => {
    const pattern = new RegExp(`^${config.matcher[0] ?? ""}$`, "u");
    expect(pattern.test("/api/health")).toBe(false);
    expect(pattern.test("/api/payments/webhooks/tamara")).toBe(false);
    expect(pattern.test("/admin/login")).toBe(true);
  });

  it("X-Forwarded-Host لا أثر له", async () => {
    const headers = { "x-forwarded-host": "evil.test" };
    expect((await visit("yalla.example", "/account", { headers })).location).toBe(
      `${CLUB}/account`,
    );
    const spoof = { "x-forwarded-host": "club.example" };
    expect((await visit("evil.test", "/", { headers: spoof })).status).toBe(404);
  });

  it("بلا مضيف مستقل: كل شيء على SITE_URL، والاسم المعروف يصل إلى ‎/online‎", async () => {
    vi.stubEnv("YALLA_START_DOMAIN", "");
    expect((await visit("club.example", "/online")).status).toBe(200);
    expect((await visit("127.0.0.1:3100", "/online/today")).status).toBe(200);
    expect((await visit("start.mastersway.co", "/")).location).toBe(`${CLUB}/online`);
  });

  it("بلا SITE_URL صالح لا تحويل (الإقلاع يرفض هذا الإعداد أصلًا)", async () => {
    vi.stubEnv("SITE_URL", "");
    expect((await visit("yallastart.co", "/account")).location).toBeNull();
  });
});
