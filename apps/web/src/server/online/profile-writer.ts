import "server-only";
import { getDb } from "../db";
import { currentEnrollment, isProgramOpen } from "./auth";
import { mergeProfileMeta, type ExtendedProfileMeta } from "./profile-reader";
import { protect } from "./vault";

const MAX_LOCK_RETRIES = 2;

type MetaUpdater = (existing: ExtendedProfileMeta) => ExtendedProfileMeta;

/** بيانات البرنامج (المسوحات، قائمة التسوق): تُرفض أثناء التجميد كبقية البرنامج. */
export async function patchEnrollmentMeta(updater: MetaUpdater): Promise<boolean> {
  const enrollment = await currentEnrollment();
  return enrollment !== null && isProgramOpen(enrollment)
    ? patchMeta(enrollment.orderId, updater)
    : false;
}

/** بيانات صفحة الحساب: متاحة أثناء التجميد أيضًا. */
export async function patchAccountMeta(updater: MetaUpdater): Promise<boolean> {
  const enrollment = await currentEnrollment();
  return enrollment !== null ? patchMeta(enrollment.orderId, updater) : false;
}

async function patchMeta(orderId: string, updater: MetaUpdater): Promise<boolean> {
  const db = getDb();
  for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt += 1) {
    const fresh = await db.digitalEnrollment.findUnique({
      where: { orderId },
      select: { orderId: true, profile: true, profileRevision: true },
    });
    if (!fresh) return false;
    const nextProfile = mergeProfileMeta(fresh.orderId, fresh.profile, updater);
    if (!nextProfile) return false;
    const res = await db.digitalEnrollment.updateMany({
      where: { orderId: fresh.orderId, profileRevision: fresh.profileRevision },
      data: {
        profile: protect(nextProfile, `profile:${fresh.orderId}`),
        profileRevision: { increment: 1 },
      },
    });
    if (res.count === 1) return true;
  }
  return false;
}
