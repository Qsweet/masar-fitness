import { hasPermission, type Permission, type StaffRole } from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";
import { COMPLAINT_ADMIN_ROUTES } from "@/config/admin-complaints";
import type { AdminDictionary } from "@/i18n/admin";
import type { AdminIconName } from "../admin-icon";
import { SERVICE_SECTIONS, type ServiceNavKey } from "./nav-services";

/**
 * أقسام اللوحة في مجموعاتها. المبني فقط: كل قسم بصلاحيته، وما لا يملكه الموظف لا يظهر له (والصفحة
 * نفسها ترفضه)، والمجموعة الفارغة لا تظهر. مجموعات المراحل القادمة (التسويق وما بعده) تُضاف هنا مع
 * صفحاتها.
 */
export interface NavItem {
  readonly key: NavKey;
  readonly href: string;
  readonly label: string;
  readonly icon: AdminIconName;
}

export interface NavGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly NavItem[];
}

export type NavKey =
  | "overview"
  | "orders"
  | "abandoned"
  | "customers"
  | "leads"
  | "plans"
  | "promotions"
  | "showcase"
  | "installments"
  | "salesSettings"
  | "contentTexts"
  | "contentSlider"
  | "contentMedia"
  | "contentSettings"
  | "contentPublishing"
  | "blog"
  | "blogPeople"
  | "blogGeneration"
  | "online"
  | "onlinePrograms"
  | "onlineCases"
  | "onlineEnrollments"
  | "onlineScans"
  | "onlineContent"
  | "partners"
  | "staff"
  | "audit"
  | "integrations"
  | "account"
  | "complaints"
  | ServiceNavKey;
type GroupKey = keyof AdminDictionary["nav"]["groups"];

interface Section {
  readonly key: NavKey;
  readonly href: string;
  readonly icon: AdminIconName;
  readonly permission: Permission;
}

const GROUPS: readonly { readonly id: GroupKey; readonly sections: readonly Section[] }[] = [
  {
    id: "general",
    sections: [
      { key: "overview", href: ADMIN_ROUTES.home, icon: "overview", permission: "overview.read" },
    ],
  },
  {
    id: "sales",
    sections: [
      { key: "orders", href: ADMIN_ROUTES.orders, icon: "orders", permission: "orders.read" },
      {
        key: "abandoned",
        href: ADMIN_ROUTES.abandoned,
        icon: "cart",
        permission: "orders.read",
      },
      {
        key: "customers",
        href: ADMIN_ROUTES.customers,
        icon: "customers",
        permission: "customers.read",
      },
      { key: "leads", href: ADMIN_ROUTES.leads, icon: "chat", permission: "customers.read" },
      { key: "plans", href: ADMIN_ROUTES.plans, icon: "plans", permission: "catalog.read" },
      {
        key: "promotions",
        href: ADMIN_ROUTES.promotions,
        icon: "promotions",
        permission: "promotions.read",
      },
      {
        key: "showcase",
        href: ADMIN_ROUTES.showcase,
        icon: "calendar",
        permission: "promotions.read",
      },
      {
        key: "partners",
        href: ADMIN_ROUTES.partners,
        icon: "store",
        permission: "promotions.read",
      },
      {
        key: "installments",
        href: ADMIN_ROUTES.installments,
        icon: "card",
        permission: "sales.settings",
      },
      {
        key: "salesSettings",
        href: ADMIN_ROUTES.salesSettings,
        icon: "settings",
        permission: "sales.settings",
      },
    ],
  },
  { id: "services", sections: SERVICE_SECTIONS },
  {
    id: "online",
    sections: [
      { key: "online", href: ADMIN_ROUTES.online, icon: "activity", permission: "catalog.read" },
      {
        key: "onlinePrograms",
        href: ADMIN_ROUTES.onlinePrograms,
        icon: "dumbbell",
        permission: "catalog.read",
      },
      {
        key: "onlineCases",
        href: ADMIN_ROUTES.onlineCases,
        icon: "chat",
        permission: "health.read",
      },
      {
        key: "onlineScans",
        href: ADMIN_ROUTES.onlineScans,
        icon: "eye",
        permission: "health.read",
      },
      {
        key: "onlineEnrollments",
        href: ADMIN_ROUTES.onlineEnrollments,
        icon: "members",
        permission: "customers.read",
      },
      {
        key: "onlineContent",
        href: ADMIN_ROUTES.onlineContent,
        icon: "globe",
        permission: "content.publish",
      },
    ],
  },
  {
    id: "content",
    sections: [
      {
        key: "contentTexts",
        href: ADMIN_ROUTES.contentTexts,
        icon: "texts",
        permission: "content.read",
      },
      {
        key: "contentSlider",
        href: ADMIN_ROUTES.contentSlider,
        icon: "slider",
        permission: "content.read",
      },
      {
        key: "contentSettings",
        href: ADMIN_ROUTES.contentSettings,
        icon: "settings",
        permission: "content.read",
      },
      {
        key: "contentMedia",
        href: ADMIN_ROUTES.contentMedia,
        icon: "image",
        permission: "content.read",
      },
      {
        key: "contentPublishing",
        href: ADMIN_ROUTES.content,
        icon: "publish",
        permission: "content.read",
      },
    ],
  },
  {
    id: "blog",
    sections: [
      { key: "blog", href: ADMIN_ROUTES.blog, icon: "article", permission: "blog.read" },
      {
        key: "blogPeople",
        href: ADMIN_ROUTES.blogPeople,
        icon: "staff",
        permission: "blog.people",
      },
      {
        key: "blogGeneration",
        href: ADMIN_ROUTES.blogGeneration,
        icon: "system",
        permission: "blog.publish",
      },
    ],
  },
  {
    id: "management",
    sections: [
      {
        key: "complaints",
        href: COMPLAINT_ADMIN_ROUTES.list,
        icon: "chat",
        permission: "complaints.manage",
      },
      { key: "staff", href: ADMIN_ROUTES.staff, icon: "staff", permission: "staff.manage" },
      { key: "audit", href: ADMIN_ROUTES.audit, icon: "audit", permission: "audit.read" },
      {
        key: "integrations",
        href: ADMIN_ROUTES.integrations,
        icon: "plug",
        permission: "integrations.manage",
      },
    ],
  },
  {
    id: "personal",
    sections: [
      { key: "account", href: ADMIN_ROUTES.account, icon: "account", permission: "account.self" },
    ],
  },
];

/** مجموعة «الحساب»: في الدرج على الهاتف، وفي قائمة الحساب على الشاشة الواسعة (§4.1). */
export const PERSONAL_GROUP: GroupKey = "personal";

/** أقسام مغلقة بعلم في هذا النشر: مجموعة الخدمات كلها، وقسم الشكاوى وحده (القرار 185). */
export interface NavFlags {
  readonly services: boolean;
  readonly complaints: boolean;
}

export function navGroupsFor(
  role: StaffRole,
  dictionary: AdminDictionary,
  flags: NavFlags,
): NavGroup[] {
  return GROUPS.filter((group) => group.id !== "services" || flags.services)
    .map((group) => ({
      id: group.id,
      label: dictionary.nav.groups[group.id],
      items: group.sections
        .filter((section) => section.key !== "complaints" || flags.complaints)
        .filter((section) => hasPermission(role, section.permission))
        .map(({ key, href, icon }) => ({ key, href, icon, label: dictionary.nav[key] })),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * وجهة الموظف الأولى (جذر اللوحة ورابط الشعار): «نظرة عامة» لمن يقرؤها، وإلا نصوص الموقع، وإلا حسابه.
 */
export function staffHomePath(role: StaffRole): string {
  if (hasPermission(role, "overview.read")) {
    return ADMIN_ROUTES.home;
  }
  return hasPermission(role, "content.read") ? ADMIN_ROUTES.contentTexts : ADMIN_ROUTES.account;
}
