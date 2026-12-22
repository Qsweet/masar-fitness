import "server-only";
import { getDb } from "../db";
import { currentEnrollment } from "./auth";
import { mergeProfileMeta, type ExtendedProfileMeta } from "./profile-reader";
import { protect } from "./vault";

const MAX_LOCK_RETRIES = 2;

export async function patchEnrollmentMeta(
  updater: (existing: ExtendedProfileMeta) => ExtendedProfileMeta,
): Promise<boolean> {
  const sessionEnrollment = await currentEnrollment();
  if (!sessionEnrollment) return false;
  const db = getDb();
  for (let attempt = 0; attempt < MAX_LOCK_RETRIES; attempt += 1) {
    const fresh = await db.digitalEnrollment.findUnique({
      where: { orderId: sessionEnrollment.orderId },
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
