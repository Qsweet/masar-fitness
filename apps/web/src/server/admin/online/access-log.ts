import "server-only";
import { staffActor, type AuditEntityFilter } from "@masar/db";
import { getDb } from "@/server/db";

/**
 * كيان سطر التدقيق النادي نفسه: السطر لا يسمّي مشتركًا، وقيد القاعدة على `entity_type` يقبله بلا
 * ترحيل. الحدث هو الذي يقول ما فُتح.
 */
const VIEW_AUDIT_ENTITY = "club" satisfies AuditEntityFilter;

export type HealthDataView = "online.cases.viewed" | "online.scans.viewed";

interface Viewer {
  readonly id: string;
  readonly clubId: string;
}

/**
 * يسجّل أن موظفًا فتح صفحة تفكّ تشفير بيانات صحية: من، ومتى، وكم سجلًا. لا محتوى ولا هوية مشترك في
 * السطر. الصفحة الفارغة لا تفكّ شيئًا فلا تُسجَّل. روابط اللوحة بلا جلب مسبق، فالسطر فتح فعلي.
 */
export async function recordHealthDataView(
  staff: Viewer,
  action: HealthDataView,
  rows: number,
): Promise<void> {
  if (rows === 0) {
    return;
  }
  await getDb().auditLog.create({
    data: {
      clubId: staff.clubId,
      entityType: VIEW_AUDIT_ENTITY,
      entityId: staff.clubId,
      action,
      actor: staffActor(staff.id),
      data: { staffId: staff.id, rows },
      createdAt: new Date(),
    },
  });
}
