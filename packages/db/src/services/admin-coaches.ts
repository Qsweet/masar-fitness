/** قراءة المدربين للوحة (القرار 179): الملف العام والساعات. لا عمود راتب ولا جوال ولا هوية ليُقرأ. */
import type { AutoSlotSetting, LocalizedText, ServiceCategory, WeeklyWindow } from "@masar/domain";
import type { Db } from "../client";
import { categoryOf } from "./entitlement-read";

export interface AdminCoach {
  readonly id: string;
  readonly name: LocalizedText;
  readonly category: ServiceCategory;
  readonly active: boolean;
  readonly photo: { readonly id: string; readonly hash: string } | null;
  readonly bio: LocalizedText;
  readonly certificates: readonly string[];
  readonly hours: readonly WeeklyWindow[];
  /** المواعيد تلقائيًا من ساعاته (القرار 189). */
  readonly autoSlots: AutoSlotSetting;
  readonly updatedAt: Date;
}

async function load(db: Db, where: { clubId: string; id?: string }): Promise<AdminCoach[]> {
  const rows = await db.serviceCoach.findMany({
    where,
    orderBy: [{ active: "desc" }, { nameAr: "asc" }, { id: "asc" }],
    include: {
      photo: { select: { id: true, sha256: true } },
      hours: { orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: { ar: row.nameAr, en: row.nameEn },
    category: categoryOf(row.category),
    active: row.active,
    photo: row.photo === null ? null : { id: row.photo.id, hash: row.photo.sha256 },
    bio: { ar: row.bioAr, en: row.bioEn },
    certificates: row.certificates,
    hours: row.hours.map(({ weekday, startMinute, endMinute }) => ({
      weekday,
      startMinute,
      endMinute,
    })),
    autoSlots: {
      enabled: row.autoSlots,
      minutes: row.autoSlotMinutes,
      capacity: row.autoSlotCapacity,
    },
    updatedAt: row.updatedAt,
  }));
}

export function listServiceCoaches(db: Db, clubId: string): Promise<AdminCoach[]> {
  return load(db, { clubId });
}

export async function getServiceCoach(
  db: Db,
  clubId: string,
  id: string,
): Promise<AdminCoach | null> {
  return (await load(db, { clubId, id }))[0] ?? null;
}
