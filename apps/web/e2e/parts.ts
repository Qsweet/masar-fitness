/**
 * أجزاء اختبارات المتصفح في CI: كل جزء على جهاز مستقل بقاعدة مستقلة، فلا ينتظر جزءٌ جزءًا. الترتيب داخل
 * الجزء يبقى بـ`dependencies` كما هو، وما خرج منها إلى جهاز آخر يسقط: كان ترتيبًا على قاعدة مشتركة لا غير.
 * مشروع جديد يُضاف إلى جزء واحد هنا، وإلا فشل تحميل الإعداد نفسه (لا يُتخطى اختبار صامتًا).
 */
export const E2E_PARTS: Readonly<Record<string, readonly string[]>> = {
  site: [
    "public-text",
    "plan-picker-390",
    "plan-picker-1440",
    "plan-picker-checkout",
    "quality-390",
    "quality-1440",
    "indexable",
    "mobile-390",
    "desktop-1440",
  ],
  store: [
    "header-cart",
    "header-online",
    "screens",
    "checkout-390",
    "checkout-1440",
    "payments-390",
    "payments-1440",
    "portal-390",
    "portal-1440",
  ],
  "admin-phone": ["admin-390", "admin-preview"],
  "admin-desktop": ["admin-1440"],
  // سلسلة تنشر على نادي الموقع العام نفسه ثم تعيده: واحد بعد واحد دائمًا
  publishing: [
    "content-site",
    "content-slider",
    "slider-kit",
    "tracking-site",
    "site-settings",
    "showcase",
    "blog-site",
    "announcement",
    "rating-site",
    "online-purchase",
    "services-site",
    "services-month",
    "tracking-private",
    "contract-sign",
    "contract-yalla",
    "trial-yalla",
    "plans-launch",
  ],
};

interface NamedProject {
  readonly name: string;
  readonly dependencies?: string[];
}

function assertEveryProjectOnce(names: readonly string[]): void {
  const listed = Object.values(E2E_PARTS).flat();
  const wrong = [
    ...names.filter((name) => listed.filter((entry) => entry === name).length !== 1),
    ...listed.filter((name) => !names.includes(name)),
  ];
  if (wrong.length > 0) {
    throw new Error(`e2e/parts.ts: each project belongs to exactly one part: ${wrong.join(", ")}`);
  }
}

/** مشاريع الجزء وحدها؛ بلا جزء (التشغيل المحلي) كل المشاريع كما هي. */
export function projectsOfPart<T extends NamedProject>(
  part: string | undefined,
  projects: readonly T[],
): T[] {
  assertEveryProjectOnce(projects.map((project) => project.name));
  if (part === undefined || part === "") {
    return [...projects];
  }
  const names = E2E_PARTS[part];
  if (names === undefined) {
    throw new Error(`E2E_PART must be one of: ${Object.keys(E2E_PARTS).join(", ")}`);
  }
  return projects
    .filter((project) => names.includes(project.name))
    .map((project) => ({
      ...project,
      dependencies: (project.dependencies ?? []).filter((name) => names.includes(name)),
    }));
}
