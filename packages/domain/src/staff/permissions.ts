import type { StaffRole } from "./roles";

/**
 * صلاحيات لوحة التحكم. تُضاف صلاحيات كل مرحلة معها (`catalog.*`, `orders.*`, `content.*`…).
 * `overview.read`: أرقام الطلبات في «نظرة عامة»، وهي بيانات مبيعات لا يراها المحرر (القرار 62).
 * `system.read`: بطاقة حالة النظام (الشراء، الدفع، الفهرسة، الإصدار) للمالك والمدير (القرار 64).
 * صلاحيات المبيعات (ADMIN_A2_SALES §2): `orders.settle` تسجيل دفع يدوي يفعّل اشتراكًا بلا تحقق مزوّد،
 * فهي للمالك والمدير وحدهما؛ و`sales.settings` سياسات مختومة على كل طلب، فهي للمالك وحده.
 * `health.read` (القرار 159): أسئلة المشتركين للمدرب ومسوح القوام، وفيها إصابات وحمل. للمالك والمدير
 * وحدهما، ولا تتبع `customers.read`؛ وكل قراءة لها سطر تدقيق.
 * صلاحيات المحتوى (ADMIN_A3_CONTENT §2): القراءة (ومعها المعاينة) والكتابة في المسودة للمحرر أيضًا؛
 * `content.facts` اسم النادي وحقائقه (خطأ فيها يدّعي أو يضلّل)، و`content.publish` ما يغيّر الموقع
 * الحي (النشر والاسترجاع وتجاهل المسودة)، فهما للمالك والمدير. `content.purge` حذف صورة من المكتبة
 * نهائيًا (لا رجعة فيه)، فهو للمالك وحده (ADMIN_A3_SLIDER §6.3).
 * صلاحيتا الربط (ADMIN_A5_TRACKING §8): `integrations.manage` التفعيل والمعرّفات العامة وحدث الاختبار
 * للمالك والمدير، و`integrations.secrets` كتابة المفتاح الخادمي أو حذفه للمالك وحده.
 * صلاحيات المدونة (القرار 126): `blog.read` و`blog.write` القراءة وكتابة المسودات للمحرر والمدير والمالك؛
 * `blog.review` شاشة المراجعة لهم أيضًا، والموافقة نفسها لا تُسجَّل إلا من حساب مربوط بمراجع مسمّى نشط موافق؛
 * `blog.publish` النشر والأرشفة للمالك والمدير؛ `blog.people` إدارة المؤلفين والمراجعين للمالك والمدير؛
 * `blog.publish_unreviewed` نشر دفعة الإطلاق بلا مراجعة للمالك وحده (القرار 153)؛
 * `blog.pipeline` سقف إنفاق خط التوليد ووتيرته للمالك وحده (ميزانيته).
 * صلاحيات الخدمات (القرار 179): `services.read` الجدول والمدربون والحجوزات، و`services.book` الحجز لعميل
 * وتسجيل الحضور، للمبيعات أيضًا؛ `services.manage` المدربون والمواعيد وساعات الحصص وإلغاء النادي للمالك
 * والمدير؛ `services.licence` تأكيد ترخيص التأهيل الرياضي للمالك وحده. الباقات وأسعارها بـ`catalog.*`.
 * `complaints.manage` (القرار 185): قراءة الشكاوى ومعالجتها. فيها شكاوى على الموظفين والمدربين، فهي للمالك
 * والمدير وحدهما ولا تتبع `customers.read`؛ وكل قراءة لها سطر تدقيق.
 */
export const PERMISSIONS = [
  "staff.manage",
  "audit.read",
  "overview.read",
  "system.read",
  "account.self",
  "catalog.read",
  "catalog.write",
  "catalog.publish",
  "promotions.read",
  "promotions.write",
  "orders.read",
  "orders.cancel",
  "orders.settle",
  "customers.read",
  "customers.reveal_phone",
  "customers.unlock_sign_in",
  "health.read",
  "sales.settings",
  "content.read",
  "content.write",
  "content.facts",
  "content.publish",
  "content.purge",
  "integrations.manage",
  "integrations.secrets",
  "blog.read",
  "blog.write",
  "blog.review",
  "blog.publish",
  "blog.people",
  "blog.publish_unreviewed",
  "blog.pipeline",
  "services.read",
  "services.book",
  "services.manage",
  "services.licence",
  "complaints.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * خريطة الأدوار. الرفض هو الافتراضي: ما ليس مذكورًا هنا ممنوع.
 * المالك كل شيء؛ المدير كل شيء عدا إدارة الموظفين وكتابة مفاتيح الربط الخادمية؛ المحرر المحتوى
 * والمدونة (A3/A4)؛ المبيعات الطلبات والعملاء (A2).
 */
/** ما يقرؤه دور المبيعات ويفعله: يرى ويلغي معلّقًا ويكشف جوالًا ويفك قفل دخول عميل، ولا يغيّر سعرًا ولا يسجّل دفعًا. */
const SALES_DESK: readonly Permission[] = [
  "catalog.read",
  "promotions.read",
  "orders.read",
  "orders.cancel",
  "customers.read",
  "customers.reveal_phone",
  "customers.unlock_sign_in",
  "services.read",
  "services.book",
];

/** ما يزيده المدير على المبيعات: الكتابة في الكتالوج والعروض، وتسجيل الدفع اليدوي. */
const SALES_MANAGEMENT: readonly Permission[] = [
  ...SALES_DESK,
  "catalog.write",
  "catalog.publish",
  "promotions.write",
  "orders.settle",
  "services.manage",
];

/** ما يكتبه المحرر: المسودة ومعاينتها، بلا نشر ولا حقائق النادي. */
const CONTENT_EDITING: readonly Permission[] = ["content.read", "content.write"];

/** ما يزيده المدير على المحرر في المحتوى. */
const CONTENT_MANAGEMENT: readonly Permission[] = [
  ...CONTENT_EDITING,
  "content.facts",
  "content.publish",
];

/** المدونة للمحرر: القراءة والمسودات وشاشة المراجعة (الموافقة بحساب مراجع مسمّى فقط). */
const BLOG_EDITING: readonly Permission[] = ["blog.read", "blog.write", "blog.review"];

/** ما يزيده المدير على المحرر في المدونة: النشر والأشخاص. */
const BLOG_MANAGEMENT: readonly Permission[] = [...BLOG_EDITING, "blog.publish", "blog.people"];

const ROLE_PERMISSIONS: Readonly<Record<StaffRole, readonly Permission[]>> = {
  owner: [
    "staff.manage",
    "audit.read",
    "overview.read",
    "system.read",
    "account.self",
    ...SALES_MANAGEMENT,
    "health.read",
    "complaints.manage",
    "sales.settings",
    ...CONTENT_MANAGEMENT,
    "content.purge",
    "integrations.manage",
    "integrations.secrets",
    ...BLOG_MANAGEMENT,
    "blog.publish_unreviewed",
    "blog.pipeline",
    "services.licence",
  ],
  manager: [
    "audit.read",
    "overview.read",
    "system.read",
    "account.self",
    ...SALES_MANAGEMENT,
    "health.read",
    "complaints.manage",
    ...CONTENT_MANAGEMENT,
    "integrations.manage",
    ...BLOG_MANAGEMENT,
  ],
  editor: ["account.self", ...CONTENT_EDITING, ...BLOG_EDITING],
  sales: ["overview.read", "account.self", ...SALES_DESK],
};

export function hasPermission(role: StaffRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsOf(role: StaffRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}
