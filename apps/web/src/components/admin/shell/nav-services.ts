import type { Permission } from "@masar/domain";
import { SERVICE_ROUTES } from "@/config/admin-services";
import type { AdminIconName } from "../admin-icon";

/** أقسام «الخدمات والحجوزات» (القرار 179): تظهر والعلم مفتوح وحده. */
export type ServiceNavKey =
  | "services"
  | "servicePackages"
  | "serviceCoaches"
  | "serviceSchedule"
  | "serviceBookings"
  | "serviceSettings";

interface ServiceSection {
  readonly key: ServiceNavKey;
  readonly href: string;
  readonly icon: AdminIconName;
  readonly permission: Permission;
}

export const SERVICE_SECTIONS: readonly ServiceSection[] = [
  { key: "services", href: SERVICE_ROUTES.overview, icon: "activity", permission: "services.read" },
  {
    key: "servicePackages",
    href: SERVICE_ROUTES.packages,
    icon: "plans",
    permission: "catalog.read",
  },
  {
    key: "serviceCoaches",
    href: SERVICE_ROUTES.coaches,
    icon: "members",
    permission: "services.read",
  },
  {
    key: "serviceSchedule",
    href: SERVICE_ROUTES.schedule,
    icon: "calendar",
    permission: "services.read",
  },
  {
    key: "serviceBookings",
    href: SERVICE_ROUTES.bookings,
    icon: "check",
    permission: "services.read",
  },
  {
    key: "serviceSettings",
    href: SERVICE_ROUTES.settings,
    icon: "settings",
    permission: "services.manage",
  },
];
