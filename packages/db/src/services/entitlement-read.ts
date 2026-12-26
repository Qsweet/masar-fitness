/** قراءة حق الخدمة ورصيده (القرار 173). الحالة المعروضة تُشتق بـ`entitlementStanding`. */
import {
  DomainError,
  entitlementStanding,
  isEntitlementOpen,
  isEntitlementStatus,
  isServiceCategory,
  type EntitlementRecord,
  type EntitlementStanding,
  type ServiceCategory,
  type ServicePackage,
} from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";

interface PackageColumns {
  readonly sessionsTotal: number | null;
  readonly daysPerWeek: number | null;
}

/** شكل الباقة من عموديها؛ القيد `service_offers_package_shape` يضمن واحدًا منهما. */
export function packageOf(row: PackageColumns): ServicePackage {
  if (row.sessionsTotal !== null) {
    return { kind: "sessions", sessions: row.sessionsTotal };
  }
  if (row.daysPerWeek !== null) {
    return { kind: "period", daysPerWeek: row.daysPerWeek };
  }
  throw new DomainError("invariant", "service_entitlement.package_missing");
}

export function categoryOf(value: string): ServiceCategory {
  if (!isServiceCategory(value)) {
    throw new DomainError("invariant", "service.category_unknown");
  }
  return value;
}

export interface ServiceEntitlementView extends EntitlementStanding {
  readonly id: string;
  readonly orderId: string;
  readonly customerId: string;
  readonly category: ServiceCategory;
  readonly package: ServicePackage;
  readonly sessionMinutes: number;
  readonly private: boolean;
}

/** حق الطلب برصيده الآن، أو null لطلب بلا خدمة. */
export async function findServiceEntitlement(
  db: Db | Tx,
  orderId: string,
  now: Date,
): Promise<ServiceEntitlementView | null> {
  const row = await db.serviceEntitlement.findUnique({ where: { orderId } });
  if (row === null || !isEntitlementStatus(row.status)) {
    return null;
  }
  const sessionsUsed = await db.serviceBooking.count({
    where: { entitlementId: row.id, status: { in: ["attended", "no_show"] } },
  });
  const record: EntitlementRecord = {
    status: row.status,
    category: categoryOf(row.category),
    package: packageOf(row),
    validUntil: row.validUntil,
    sessionsBooked: row.sessionsBooked,
    sessionsUsed,
  };
  return {
    id: row.id,
    orderId: row.orderId,
    customerId: row.customerId,
    category: record.category,
    package: record.package,
    sessionMinutes: row.sessionMinutes,
    private: row.private,
    ...entitlementStanding(record, now),
  };
}

/** هل على الطلب حق خدمة سارٍ لم يبلغ نهايته؟ يمنع إغلاق حادثة «رجع المال» حتى يُغلق الحق. */
export async function hasOpenServiceEntitlement(
  tx: Tx,
  orderId: string,
  now: Date,
): Promise<boolean> {
  const row = await tx.serviceEntitlement.findUnique({
    where: { orderId },
    select: { status: true, validUntil: true },
  });
  if (row === null || !isEntitlementStatus(row.status)) {
    return false;
  }
  return isEntitlementOpen({ status: row.status, validUntil: row.validUntil }, now);
}

/** هل الطلب لخدمة خاصة؟ اسمها لا يخرج إلى مزوّد ولا منصة ولا قائمة متابعة. */
export async function isPrivateServiceOrder(db: Db | Tx, orderId: string): Promise<boolean> {
  const row = await db.serviceEntitlement.findUnique({
    where: { orderId },
    select: { private: true },
  });
  return row?.private === true;
}
