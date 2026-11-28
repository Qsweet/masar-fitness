/**
 * إنشاء عرض الواجهة وتعديله (القرار 116). التعديل يقفل الصف `FOR UPDATE` ويقارن رمز القفل المتفائل.
 * كل كتابة سطر تدقيق `showcase_offer`. لا حذف: البديل الإخفاء.
 */
import { DomainError, err, ok, type Result, type ShowcaseOfferContent } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type AuditValue, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { nextUpdatedAt } from "../promotions-admin/write-promotion";
import {
  showcaseColumns,
  showcaseContent,
  showcaseLockToken,
  type ShowcaseColumns,
} from "./columns";

export const SHOWCASE_AUDIT_ACTIONS = ["showcase_offer_created", "showcase_offer_updated"] as const;

export interface ShowcaseWriteInput {
  readonly clubId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
  readonly content: ShowcaseOfferContent;
}

export interface ShowcaseUpdateInput extends ShowcaseWriteInput {
  readonly id: string;
  readonly lockToken: string;
}

/** حقائق التدقيق بلا نصوص (المفاتيح لا تشبه اسمًا ولا جوالًا). */
function auditData(content: ShowcaseOfferContent, changed: readonly string[]) {
  return {
    cta: content.cta,
    visible: content.visible,
    sortOrder: content.sortOrder,
    productId: content.productId,
    promotionId: content.promotionId,
    showPrice: content.showPrice,
    groupSize: content.groupSize,
    endsAt: content.endsAt?.toISOString() ?? null,
    changed: changed.join(","),
  } satisfies Record<string, AuditValue>;
}

function audit(tx: Tx, input: ShowcaseWriteInput, id: string, action: string, changed: string[]) {
  return writeAudit(tx, {
    clubId: input.clubId,
    entityType: "showcase_offer",
    entityId: id,
    action,
    fromState: null,
    toState: input.content.visible ? "visible" : "hidden",
    actor: input.actor,
    data: auditData(input.content, changed),
    at: input.now,
  });
}

export function createShowcaseOffer(
  db: Db,
  input: ShowcaseWriteInput,
): Promise<Result<string, DomainError>> {
  return inTransaction(db, async (tx) => {
    const row = await tx.showcaseOffer.create({
      data: {
        clubId: input.clubId,
        ...showcaseColumns(input.content),
        createdAt: input.now,
        updatedAt: input.now,
      },
      select: { id: true },
    });
    await audit(tx, input, row.id, "showcase_offer_created", []);
    return ok(row.id);
  });
}

/** أسماء الأعمدة التي تغيّرت (للتدقيق، ولرفض الحفظ بلا تغيير). */
function changedColumns(before: ShowcaseColumns, after: ShowcaseColumns): string[] {
  const same = (a: unknown, b: unknown) =>
    a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
  return (Object.keys(after) as (keyof ShowcaseColumns)[]).filter(
    (key) => !same(before[key] ?? null, after[key] ?? null),
  );
}

export function updateShowcaseOffer(
  db: Db,
  input: ShowcaseUpdateInput,
): Promise<Result<string, DomainError>> {
  return inTransaction(db, async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM showcase_offers
      WHERE id = ${input.id}::uuid AND club_id = ${input.clubId}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      return err(new DomainError("not_found", "showcase.not_found"));
    }
    const row = await tx.showcaseOffer.findUniqueOrThrow({ where: { id: input.id } });
    if (showcaseLockToken(row.updatedAt) !== input.lockToken) {
      return err(new DomainError("conflict", "showcase.stale_edit"));
    }
    const after = showcaseColumns(input.content);
    const changed = changedColumns(showcaseColumns(showcaseContent(row)), after);
    if (changed.length === 0) {
      return err(new DomainError("conflict", "showcase.no_changes"));
    }
    await tx.showcaseOffer.update({
      where: { id: input.id },
      data: { ...after, updatedAt: nextUpdatedAt(row.updatedAt, input.now) },
    });
    await audit(tx, input, input.id, "showcase_offer_updated", changed);
    return ok(input.id);
  });
}
