import { STAFF_ROLES } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { navGroupsFor } from "./nav-model";
import { breadcrumbTrail, isCurrentSection } from "./nav-paths";

const dictionary = getAdminDictionary();
/** `SERVICES_ENABLED` و`COMPLAINTS_ENABLED` مغلقان افتراضيًا. */
const CLOSED = { services: false, complaints: false };
const OPEN = { services: true, complaints: true };

function labels(role: (typeof STAFF_ROLES)[number]): [string, string[]][] {
  return navGroupsFor(role, dictionary, CLOSED).map((group) => [
    group.label,
    group.items.map((item) => item.label),
  ]);
}

/** ما يراه المالك والمدير من يلا ستارت قبل محرر صفحته (لمن ينشر المحتوى). */
const ONLINE_DESK = [
  "لوحة يلا ستارت",
  "برامج يلا ستارت",
  "استفسارات المشتركين",
  "قراءات القوام والأداء",
  "مشتركو يلا ستارت",
];

describe("مجموعات التنقل بحسب الدور", () => {
  it("لا أيقونة تتكرر داخل مجموعة واحدة: الأيقونة تميّز القسم في الشريط المطوي", () => {
    for (const group of navGroupsFor("owner", dictionary, OPEN)) {
      const icons = group.items.map((item) => item.icon);
      expect(new Set(icons).size, group.label).toBe(icons.length);
    }
  });

  it("المالك يرى المجموعات الست، والمبيعات ثم المحتوى ثم المدونة بين «عام» و«الإدارة»", () => {
    expect(labels("owner")).toEqual([
      ["عام", ["نظرة عامة"]],
      [
        "المبيعات",
        [
          "الطلبات",
          "السلال المتروكة",
          "التقسيط",
          "العملاء",
          "طلبات الزوار",
          "الاشتراكات والإضافات",
          "العروض والكوبونات",
          "عروض الواجهة",
          "شركاء المتجر",
          "إعدادات البيع",
        ],
      ],
      ["يلا ستارت الرقمي", [...ONLINE_DESK, "صفحة يلا ستارت"]],
      ["المحتوى", ["النصوص", "شريط الشرائح", "إعدادات الموقع", "الصور", "النشر والسجل"]],
      ["المدونة", ["المدونة", "الأشخاص", "توليد المقالات"]],
      ["الإدارة", ["الموظفون", "سجل التدقيق", "الربط والقياس"]],
      ["الحساب", ["حسابي"]],
    ]);
  });

  it("المدير بلا «الموظفون»، والمبيعات بلا مجموعتي المحتوى والإدارة", () => {
    expect(labels("manager")).toEqual([
      ["عام", ["نظرة عامة"]],
      [
        "المبيعات",
        [
          "الطلبات",
          "السلال المتروكة",
          "التقسيط",
          "العملاء",
          "طلبات الزوار",
          "الاشتراكات والإضافات",
          "العروض والكوبونات",
          "عروض الواجهة",
          "شركاء المتجر",
        ],
      ],
      ["يلا ستارت الرقمي", [...ONLINE_DESK, "صفحة يلا ستارت"]],
      ["المحتوى", ["النصوص", "شريط الشرائح", "إعدادات الموقع", "الصور", "النشر والسجل"]],
      ["المدونة", ["المدونة", "الأشخاص", "توليد المقالات"]],
      ["الإدارة", ["سجل التدقيق", "الربط والقياس"]],
      ["الحساب", ["حسابي"]],
    ]);
    expect(labels("sales")).toEqual([
      ["عام", ["نظرة عامة"]],
      [
        "المبيعات",
        [
          "الطلبات",
          "السلال المتروكة",
          "التقسيط",
          "العملاء",
          "طلبات الزوار",
          "الاشتراكات والإضافات",
          "العروض والكوبونات",
          "عروض الواجهة",
          "شركاء المتجر",
        ],
      ],
      // الاستفسارات والقراءات بيانات صحية: لمن يملك `health.read` (المالك والمدير) وحده
      ["يلا ستارت الرقمي", ["لوحة يلا ستارت", "برامج يلا ستارت", "مشتركو يلا ستارت"]],
      ["الحساب", ["حسابي"]],
    ]);
  });

  it("مجموعة المبيعات: إعدادات البيع للمالك وحده، والكتالوج والعروض لمن يقرؤهما", () => {
    const hrefs = (role: (typeof STAFF_ROLES)[number]): string[] =>
      navGroupsFor(role, dictionary, CLOSED)
        .find((group) => group.id === "sales")
        ?.items.map((item) => item.href) ?? [];
    const shared = [
      "/admin/sales/orders",
      "/admin/sales/abandoned",
      "/admin/sales/installments",
      "/admin/sales/customers",
      "/admin/sales/leads",
      "/admin/sales/plans",
      "/admin/sales/promotions",
      "/admin/sales/offers",
      "/admin/partners",
    ];
    expect(hrefs("owner")).toEqual([...shared, "/admin/sales/settings"]);
    expect(hrefs("manager")).toEqual(shared);
    expect(hrefs("sales")).toEqual(shared);
    expect(hrefs("editor")).toEqual([]);
  });

  it("المحرر: المحتوى ومقالات المدونة وحسابه، ولا صفحة تنشر فورًا، ولا مجموعة فارغة تظهر", () => {
    expect(labels("editor")).toEqual([
      ["المحتوى", ["النصوص", "شريط الشرائح", "إعدادات الموقع", "الصور", "النشر والسجل"]],
      ["المدونة", ["المدونة"]],
      ["الحساب", ["حسابي"]],
    ]);
    for (const role of STAFF_ROLES) {
      expect(navGroupsFor(role, dictionary, CLOSED).every((group) => group.items.length > 0)).toBe(
        true,
      );
    }
  });
});

describe("«الخدمات والحجوزات» خلف علمها (القرار 179)", () => {
  const group = (role: (typeof STAFF_ROLES)[number], flags: typeof CLOSED) =>
    navGroupsFor(role, dictionary, flags)
      .find((entry) => entry.id === "services")
      ?.items.map((item) => item.label);

  it("العلم مغلق: لا مجموعة لأي دور", () => {
    for (const role of STAFF_ROLES) {
      expect(group(role, CLOSED), role).toBeUndefined();
    }
  });

  it("العلم مفتوح: المالك والمدير يريان الستة، والمبيعات بلا الإعدادات، والمحرر لا شيء", () => {
    const all = [
      "نظرة على الخدمات",
      "الباقات والأسعار",
      "المدربون",
      "جدول المواعيد",
      "الحجوزات والحضور",
      "إعدادات الخدمات",
    ];
    expect(group("owner", OPEN)).toEqual(all);
    expect(group("manager", OPEN)).toEqual(all);
    expect(group("sales", OPEN)).toEqual(all.slice(0, -1));
    expect(group("editor", OPEN)).toBeUndefined();
  });

  it("جذر الخدمات يطابق نفسه وحده", () => {
    expect(isCurrentSection("/admin/services", "/admin/services")).toBe(true);
    expect(isCurrentSection("/admin/services/coaches", "/admin/services")).toBe(false);
    expect(isCurrentSection("/admin/services/coaches/new", "/admin/services/coaches")).toBe(true);
  });
});

describe("«الشكاوى والاقتراحات» خلف علمها (القرار 185)", () => {
  const shown = (role: (typeof STAFF_ROLES)[number], flags: typeof CLOSED) =>
    navGroupsFor(role, dictionary, flags).some((group) =>
      group.items.some((item) => item.key === "complaints"),
    );

  it("للمالك والمدير وحدهما، والعلم مفتوح وحده", () => {
    expect(STAFF_ROLES.filter((role) => shown(role, OPEN))).toEqual(["owner", "manager"]);
    expect(STAFF_ROLES.filter((role) => shown(role, CLOSED))).toEqual([]);
  });
});

describe("القسم الحالي", () => {
  it("الرئيسية بمطابقة تامة، وغيرها ببادئة المسار", () => {
    expect(isCurrentSection("/admin", "/admin")).toBe(true);
    expect(isCurrentSection("/admin/staff", "/admin")).toBe(false);
    expect(isCurrentSection("/admin/staff/new", "/admin/staff")).toBe(true);
    expect(isCurrentSection("/admin/staffing", "/admin/staff")).toBe(false);
  });

  it("«النشر والسجل» حالية في مساراتها وحدها، لا في النصوص تحتها", () => {
    expect(isCurrentSection("/admin/content", "/admin/content")).toBe(true);
    expect(isCurrentSection("/admin/content/history/x", "/admin/content")).toBe(true);
    expect(isCurrentSection("/admin/content/publish", "/admin/content")).toBe(true);
    expect(isCurrentSection("/admin/content/texts/hero", "/admin/content")).toBe(false);
    expect(isCurrentSection("/admin/content/texts/hero", "/admin/content/texts")).toBe(true);
  });
});

describe("مسار التنقل", () => {
  const known = {
    "/admin": "اللوحة",
    "/admin/staff": "الموظفون",
    "/admin/staff/new": "أضف موظفًا",
  };

  it("كل مقطع معروف حلقة باسمه", () => {
    expect(breadcrumbTrail("/admin/staff/new", known, "بيانات موظف")).toEqual([
      { href: "/admin", label: "اللوحة" },
      { href: "/admin/staff", label: "الموظفون" },
      { href: "/admin/staff/new", label: "أضف موظفًا" },
    ]);
    expect(breadcrumbTrail("/admin", known, "بيانات موظف")).toEqual([
      { href: "/admin", label: "اللوحة" },
    ]);
  });

  it("المعرّف في الرابط يُطابَق بنجمة: تفصيل الطلب وإجراؤه بأسمائهما", () => {
    const id = "018f4e2a-7b1c-7d3e-9f4a-5b6c7d8e9f01";
    const sales = {
      ...known,
      "/admin/sales": "المبيعات",
      "/admin/sales/orders": "الطلبات",
      "/admin/sales/orders/*": "تفصيل الطلب",
      "/admin/sales/orders/*/cancel": "إلغاء الطلب",
    };
    expect(
      breadcrumbTrail(`/admin/sales/orders/${id}/cancel`, sales, "تفصيل").map((c) => c.label),
    ).toEqual(["اللوحة", "المبيعات", "الطلبات", "تفصيل الطلب", "إلغاء الطلب"]);
    expect(breadcrumbTrail(`/admin/sales/orders/${id}`, sales, "تفصيل").at(-1)).toEqual({
      href: `/admin/sales/orders/${id}`,
      label: "تفصيل الطلب",
    });
    // مقطع ليس معرّفًا لا يُطابَق بالنجمة
    expect(breadcrumbTrail("/admin/sales/orders/export", sales, "تفصيل").at(-1)?.label).toBe(
      "تفصيل",
    );
  });

  it("المقطع المجهول (معرّف موظف) يأخذ اسم التفصيل، ولا يُقرأ من خصائص الكائن الموروثة", () => {
    const trail = breadcrumbTrail("/admin/staff/018f4e2a", known, "بيانات موظف");
    expect(trail.at(-1)).toEqual({ href: "/admin/staff/018f4e2a", label: "بيانات موظف" });
    expect(breadcrumbTrail("/constructor", known, "تفصيل")[0]?.label).toBe("تفصيل");
  });
});
