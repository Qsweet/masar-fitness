/**
 * وسوم الصور ونصها البديل (القرار 135): يكتبها الموظف في صفحة الصورة، ويختار بها خط التوليد غلاف مقال
 * من صور النادي الحقيقية وحدها (لا توليد صور). صورة بلا وسم ولا نص بديل لا تُختار.
 */
import { DomainError, err, ok, singleLine, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction } from "../commerce/transaction";

export const MAX_MEDIA_TAGS = 12;
export const MAX_TAG_LENGTH = 40;
export const MAX_ALT_LENGTH = 200;

export interface MediaTags {
  readonly tags: readonly string[];
  readonly altAr: string;
}

/** «تمرين، صالة , أوزان» ← وسوم مطبَّعة بلا تكرار، أو سبب الرفض. */
export function parseMediaTags(raw: string, alt: string): Result<MediaTags, DomainError> {
  const tags = [
    ...new Set(
      raw
        .split(/[,،\n]/u)
        .map((tag) => singleLine(tag).toLowerCase())
        .filter((tag) => tag !== ""),
    ),
  ];
  const altAr = singleLine(alt);
  if (tags.length > MAX_MEDIA_TAGS || tags.some((tag) => tag.length > MAX_TAG_LENGTH)) {
    return err(new DomainError("validation", "media.tags_invalid", { field: "tags" }));
  }
  if (altAr.length > MAX_ALT_LENGTH) {
    return err(new DomainError("validation", "media.alt_too_long", { field: "alt" }));
  }
  return ok({ tags, altAr });
}

export async function saveMediaTags(
  db: Db,
  input: {
    readonly clubId: string;
    readonly assetId: string;
    readonly actor: StaffAuditActor;
    readonly value: MediaTags;
    readonly now: Date;
  },
): Promise<Result<null, DomainError>> {
  return inTransaction(db, async (tx) => {
    const updated = await tx.mediaAsset.updateMany({
      where: { id: input.assetId, clubId: input.clubId },
      data: { tags: [...input.value.tags], altAr: input.value.altAr },
    });
    if (updated.count === 0) {
      return err(new DomainError("not_found", "media.not_found"));
    }
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "media_asset",
      entityId: input.assetId,
      action: "media_asset_tagged",
      fromState: null,
      toState: null,
      actor: input.actor,
      data: { tags: input.value.tags.length },
      at: input.now,
    });
    return ok(null);
  });
}

export async function findMediaTags(
  db: Db,
  clubId: string,
  assetId: string,
): Promise<MediaTags | null> {
  const row = await db.mediaAsset.findFirst({
    where: { id: assetId, clubId },
    select: { tags: true, altAr: true },
  });
  return row;
}

/** صور النادي الموسومة بنص بديل (مرشّحات الغلاف): المعرّف والوسوم والنص البديل فقط. */
export async function taggedMedia(
  db: Db,
  clubId: string,
): Promise<{ readonly id: string; readonly tags: readonly string[]; readonly altAr: string }[]> {
  return db.mediaAsset.findMany({
    where: { clubId, NOT: { tags: { isEmpty: true } }, altAr: { not: "" } },
    select: { id: true, tags: true, altAr: true },
    orderBy: { createdAt: "asc" },
  });
}
