/** نادي الاستيراد وموظفه من سطر الأوامر، بلا تخمين: الالتباس رفض. مشترك بين استيراد الأسعار وباقات التدريب. */
import { DomainError, err, ok, type Result } from "@masar/domain";
import type { Db } from "../client";

function refuse(reason: string): Result<never, DomainError> {
  return err(new DomainError("conflict", reason));
}

/** النادي المسمّى، أو الوحيد. */
export async function resolveImportClub(db: Db, slug: string | undefined) {
  const clubs = await db.club.findMany({ select: { id: true, slug: true } });
  const found = slug === undefined ? clubs : clubs.filter((club) => club.slug === slug);
  const [club] = found;
  return found.length === 1 && club !== undefined
    ? ok(club)
    : refuse("price_import.club_ambiguous");
}

/** المالك النشط المسمّى ببريده، أو الوحيد. دور آخر مرفوض: نشر الأسعار قرار المالك. */
export async function resolveImportStaff(db: Db, clubId: string, email: string | undefined) {
  const staff = await db.staffUser.findMany({
    where: {
      clubId,
      status: "active",
      role: "owner",
      ...(email === undefined ? {} : { email: email.toLowerCase() }),
    },
    select: { id: true },
  });
  const [only] = staff;
  return staff.length === 1 && only !== undefined
    ? ok(only.id)
    : refuse("price_import.staff_ambiguous");
}
