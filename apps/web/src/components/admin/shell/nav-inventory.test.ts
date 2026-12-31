import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { hasPermission, PERMISSIONS, STAFF_ROLES, type Permission } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { crumbLabels } from "./crumb-labels";
import { navGroupsFor } from "./nav-model";

/**
 * جرد التنقل: كل صفحة ثابتة المسار في اللوحة (قائمة أو صفحة قسم، لا تفصيل بمعرّف) لها رابط في الشريط
 * الجانبي ولوحة الأوامر، أو هي مذكورة هنا بسبب بقائها خارجه. صفحة جديدة بلا رابط ولا سبب تُسقط الاختبار.
 */
const PANEL = fileURLToPath(new URL("../../../app/admin/(panel)", import.meta.url));
const PAGE_FILE = "page.tsx";
const ADMIN_ROOT = "/admin";

/** صفحات يُوصل إليها من صفحة قسمها لا من الشريط، وسبب كلٍّ. */
const OUTSIDE_NAV: Readonly<Record<string, string>> = {
  "/admin/sales": "جذر مجموعة المبيعات في مسار التنقل: يحوّل إلى الطلبات",
  "/admin/search": "بديل لوحة الأوامر بلا JavaScript: رابطه حقل البحث في الشريط العلوي",
  "/admin/content/publish": "خطوة من «النشر والسجل»: زرها في ‎/admin/content‎ وإجراء «راجع وانشر»",
  "/admin/content/history": "سجل الإصدارات: زره في «النشر والسجل»",
  "/admin/content/discard": "تأكيد تجاهل المسودة: رابطه في «النشر والسجل»",
  "/admin/content/blog/new": "نموذج إنشاء: زره في قائمة المدونة",
  "/admin/content/blog/launch":
    "نشر دفعة الإطلاق بلا مراجعة (القرار 153): للمالك وحده، وزره في قائمة المدونة ما دام لها مرشّح",
  "/admin/content/people/new": "نموذج إنشاء: زره في قائمة الأشخاص",
  "/admin/content/slider/new": "نموذج إنشاء: زره في قائمة الشرائح وإجراء «شريحة جديدة»",
  "/admin/sales/installments/settings": "شروط التقسيط وفتحه: زره في قائمة خطط التقسيط",
  "/admin/sales/plans/new": "نموذج إنشاء: زره في قائمة الاشتراكات وإجراء «أضف اشتراكًا»",
  "/admin/sales/promotions/new": "نموذج إنشاء: زره في قائمة العروض وإجراء «أنشئ عرضًا»",
  "/admin/sales/offers/new": "نموذج إنشاء: زره في قائمة عروض الواجهة",
  "/admin/staff/new": "نموذج إنشاء: زره في قائمة الموظفين وإجراء «أضف موظفًا»",
  "/admin/partners/new": "نموذج إنشاء: زره في قائمة الشركاء",
  "/admin/partners/offers/new": "نموذج إنشاء: زره في بطاقة الشريك",
  "/admin/services/packages/new": "نموذج إنشاء: زره في كل خدمة من «الباقات والأسعار»",
  "/admin/services/coaches/new": "نموذج إنشاء: زره في قائمة المدربين",
  "/admin/services/schedule/new": "نموذج إنشاء: زره في جدول المواعيد",
  "/admin/complaints/summary": "أعداد الشكاوى: زرها في قائمة الشكاوى",
  "/admin/partners/codes": "نموذج رفع رموز: زره في عرض الشريك",
};

/** «نظرة عامة» تفتح بـ`account.self` لتحوّل من لا يقرؤها إلى صفحته الأولى، فرابطها بصلاحية أضيق. */
const NARROWER_LINK: readonly string[] = [ADMIN_ROOT];

function pageFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return pageFiles(path);
    }
    return entry.name === PAGE_FILE ? [path] : [];
  });
}

interface PanelPage {
  readonly route: string;
  readonly permission: Permission;
}

function isPermission(value: string | undefined): value is Permission {
  return PERMISSIONS.some((permission) => permission === value);
}

/** الصلاحية التي يطلبها حارس الصفحة (أول سطر فيها، وتغطيته يفرضها `guard-coverage.test.ts`). */
function guardPermission(file: string): Permission {
  const permission = /requireStaff\("([^"]+)"\)/.exec(readFileSync(file, "utf8"))?.[1];
  if (!isPermission(permission)) {
    throw new Error(`no requireStaff permission in ${file}`);
  }
  return permission;
}

/** الصفحات الثابتة المسار: ما في مساره مقطع متغيّر (`[id]`، `[...rest]`) يُفتح من قائمته. */
const STATIC_PAGES: readonly PanelPage[] = pageFiles(PANEL)
  .map((file) => ({ file, segments: relative(PANEL, file).split(sep).slice(0, -1) }))
  .filter(({ segments }) => segments.every((segment) => !segment.startsWith("[")))
  .map(({ file, segments }) => ({
    route: [ADMIN_ROOT, ...segments].join("/"),
    permission: guardPermission(file),
  }));

const dictionary = getAdminDictionary();
const linksOf = (role: (typeof STAFF_ROLES)[number]): string[] =>
  navGroupsFor(role, dictionary, { services: true, complaints: true }).flatMap((group) =>
    group.items.map((item) => item.href),
  );
const routes = STATIC_PAGES.map((page) => page.route);

describe("جرد صفحات اللوحة مقابل التنقل", () => {
  it("كل صفحة ثابتة المسار في الشريط الجانبي، أو خارجه بسبب مكتوب", () => {
    const owner = linksOf("owner");
    const orphans = routes.filter((route) => !owner.includes(route) && !(route in OUTSIDE_NAV));
    expect(orphans).toEqual([]);
  });

  it("كل رابط في الشريط صفحة قائمة، ولا يتكرر", () => {
    const owner = linksOf("owner");
    expect(owner.filter((href) => !routes.includes(href))).toEqual([]);
    expect(new Set(owner).size).toBe(owner.length);
  });

  it("قائمة «خارج الشريط» بلا مدخل ميت: كل مسار فيها صفحة قائمة وليس في الشريط", () => {
    const owner = linksOf("owner");
    for (const route of Object.keys(OUTSIDE_NAV)) {
      expect(routes, route).toContain(route);
      expect(owner, route).not.toContain(route);
    }
  });

  it("الرابط يظهر لمن تفتح له الصفحة وحده: لا رابط إلى 404، ولا صفحة مفتوحة بلا رابط", () => {
    const linked = STATIC_PAGES.filter((page) => !(page.route in OUTSIDE_NAV));
    for (const role of STAFF_ROLES) {
      const links = linksOf(role);
      for (const page of linked) {
        const allowed = hasPermission(role, page.permission);
        const shown = links.includes(page.route);
        if (NARROWER_LINK.includes(page.route)) {
          expect(!shown || allowed, `${role} ${page.route}`).toBe(true);
        } else {
          expect(shown, `${role} ${page.route}`).toBe(allowed);
        }
      }
    }
  });

  it("كل صفحة ثابتة المسار لها اسم في مسار التنقل", () => {
    const labels = crumbLabels(dictionary);
    expect(routes.filter((route) => !Object.hasOwn(labels, route))).toEqual([]);
  });
});
