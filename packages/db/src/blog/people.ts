/**
 * إدارة الأشخاص (القرار 123) للمالك والمدير. الموافقة على النشر تُسجَّل بمن سجّلها ومتى، وسحبها يمحو
 * التسجيل. الحساب المربوط من النادي نفسه، ولشخص واحد. لا حذف: البديل التعطيل.
 */
import { DomainError, err, ok, type PersonInput, type Result } from "@masar/domain";
import type { Db } from "../client";
import { isUniqueViolation } from "../commerce/sql-errors";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { nextUpdatedAt } from "../promotions-admin/write-promotion";
import { staffActor } from "../staff/audit";
import { writeBlogAudit } from "./audit";
import { lockTokenOf } from "./columns";

interface PersonWrite {
  readonly clubId: string;
  readonly staffId: string;
  readonly person: PersonInput;
  readonly now: Date;
}

function columns(person: PersonInput) {
  return {
    slug: person.slug,
    nameAr: person.name.ar,
    nameEn: person.name.en,
    roleAr: person.role.ar,
    roleEn: person.role.en,
    credentialsAr: person.credentials.ar,
    credentialsEn: person.credentials.en,
    bioAr: person.bio.ar,
    bioEn: person.bio.en,
    photoAssetId: person.photoAssetId,
    canAuthor: person.canAuthor,
    canReview: person.canReview,
    active: person.active,
    staffUserId: person.staffUserId,
  };
}

/**
 * فصل المهام (القرار 128): لا يربط موظف شخصًا بحسابه هو (فيوقّع باسم مراجع أنشأه)، ولا يُعاد توجيه حساب
 * شخص وقّع مراجعة (محفّز `people_staff_link_guard` سدّه الاحتياطي).
 */
async function assertStaffLink(
  tx: Tx,
  write: PersonWrite,
  before: { readonly id: string; readonly staffUserId: string | null } | null,
): Promise<void> {
  const target = write.person.staffUserId;
  if (target !== null && target === write.staffId && before?.staffUserId !== target) {
    abort(new DomainError("forbidden", "blog.person.self_link", { field: "staffUserId" }));
  }
  if (before !== null && before.staffUserId !== target) {
    const reviews = await tx.articleReview.count({ where: { reviewerId: before.id } });
    if (reviews > 0) {
      abort(new DomainError("conflict", "blog.person.staff_locked", { field: "staffUserId" }));
    }
  }
}

async function assertReferences(tx: Tx, clubId: string, person: PersonInput): Promise<void> {
  if (person.staffUserId !== null) {
    const staff = await tx.staffUser.count({ where: { id: person.staffUserId, clubId } });
    if (staff === 0) {
      abort(new DomainError("validation", "blog.person.staff_invalid", { field: "staffUserId" }));
    }
  }
  if (person.photoAssetId !== null) {
    const photo = await tx.mediaAsset.count({ where: { id: person.photoAssetId, clubId } });
    if (photo === 0) {
      abort(new DomainError("validation", "blog.media_not_found", { field: "photoAssetId" }));
    }
  }
}

function consentColumns(write: PersonWrite, before: { consent: boolean } | null) {
  const { consent } = write.person;
  if (before !== null && before.consent === consent) {
    return {};
  }
  return consent
    ? { consent: true, consentRecordedAt: write.now, consentRecordedBy: write.staffId }
    : { consent: false, consentRecordedAt: null, consentRecordedBy: null };
}

/** أعلام الشخص للتدقيق، ومعرّف الحساب المربوط (معرّفًا لا اسمًا). */
function flags(person: PersonInput) {
  return {
    active: person.active,
    consent: person.consent,
    canAuthor: person.canAuthor,
    canReview: person.canReview,
    staffUserId: person.staffUserId,
  };
}

function uniqueFailure(error: unknown): DomainError | null {
  if (isUniqueViolation(error, "people_club_id_slug_key")) {
    return new DomainError("conflict", "blog.person.slug_taken", { field: "slug" });
  }
  if (isUniqueViolation(error, "people_staff_user_id_key")) {
    return new DomainError("conflict", "blog.person.staff_taken", { field: "staffUserId" });
  }
  return null;
}

async function guarded<T>(work: () => Promise<Result<T, DomainError>>) {
  try {
    return await work();
  } catch (error) {
    const failure = uniqueFailure(error);
    if (failure !== null) {
      return err(failure);
    }
    throw error;
  }
}

export function createPerson(db: Db, write: PersonWrite): Promise<Result<string, DomainError>> {
  return guarded(() =>
    inTransaction(db, async (tx) => {
      await assertStaffLink(tx, write, null);
      await assertReferences(tx, write.clubId, write.person);
      const row = await tx.person.create({
        data: {
          clubId: write.clubId,
          ...columns(write.person),
          ...consentColumns(write, null),
          createdAt: write.now,
          updatedAt: write.now,
        },
        select: { id: true },
      });
      await writeBlogAudit(tx, {
        clubId: write.clubId,
        entityType: "person",
        entityId: row.id,
        action: "person_created",
        actor: staffActor(write.staffId),
        data: flags(write.person),
        at: write.now,
      });
      return ok(row.id);
    }),
  );
}

export function updatePerson(
  db: Db,
  write: PersonWrite & { readonly id: string; readonly lockToken: string },
): Promise<Result<string, DomainError>> {
  return guarded(() =>
    inTransaction(db, async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id::text AS id FROM people
        WHERE id = ${write.id}::uuid AND club_id = ${write.clubId}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        return err(new DomainError("not_found", "blog.person.not_found"));
      }
      const row = await tx.person.findUniqueOrThrow({ where: { id: write.id } });
      if (lockTokenOf(row.updatedAt) !== write.lockToken) {
        return err(new DomainError("conflict", "blog.stale_edit"));
      }
      await assertStaffLink(tx, write, row);
      await assertReferences(tx, write.clubId, write.person);
      await tx.person.update({
        where: { id: write.id },
        data: {
          ...columns(write.person),
          ...consentColumns(write, row),
          updatedAt: nextUpdatedAt(row.updatedAt, write.now),
        },
      });
      await writeBlogAudit(tx, {
        clubId: write.clubId,
        entityType: "person",
        entityId: write.id,
        action: "person_updated",
        actor: staffActor(write.staffId),
        data: flags(write.person),
        at: write.now,
      });
      return ok(write.id);
    }),
  );
}
