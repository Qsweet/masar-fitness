/**
 * محتوى واحد لمدد يلا ستارت (القرار 174). المحتوى يبقى مخزَّنًا على كل عرض (`digital_offers.content`) كما
 * تقرؤه الصورة القديمة وكل قارئ قائم، والمشاركة في الكتابة: حفظ محتوى مدة يكتبه في العروض **السارية**
 * للمدد الأخرى التي كان محتواها مطابقًا له قبل الحفظ. مدة خُصّص محتواها عمدًا لا تطابق فلا تُمس، والنسخ
 * السابقة لا تُمس أبدًا: من اشترى بها يبقى على محتواها.
 */
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import type { Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";

export interface SharedOffer {
  readonly versionId: string;
  readonly productId: string;
}

interface ShareSource {
  readonly versionId: string;
  readonly clubId: string;
  readonly content: Prisma.InputJsonObject;
  readonly staffId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/**
 * العروض السارية لمدد النادي الأخرى المطابق محتواها لمحتوى هذا العرض الآن، مقفلة بترتيب ثابت. تُستدعى قبل
 * كتابة المحتوى الجديد وتحت قفل كتالوج النادي. عرض نسخة سابقة لا يشارك: محتواه لمن اشترى بها.
 */
export async function lockSharedOffers(
  tx: Tx,
  source: Pick<ShareSource, "versionId" | "clubId" | "now">,
  productId: string,
): Promise<SharedOffer[]> {
  return tx.$queryRaw<SharedOffer[]>`
    SELECT o.version_id::text AS "versionId", p.id::text AS "productId"
    FROM digital_offers o
    JOIN product_versions v ON v.id = o.version_id
    JOIN products p ON p.id = v.product_id
    JOIN digital_offers mine ON mine.version_id = ${source.versionId}::uuid
    JOIN product_versions mv ON mv.id = mine.version_id
    WHERE p.club_id = ${source.clubId}::uuid AND p.kind = 'digital_program'
      AND p.status <> 'archived' AND p.id <> ${productId}::uuid
      AND v.valid_from <= ${source.now} AND (v.valid_until IS NULL OR v.valid_until > ${source.now})
      AND mv.valid_from <= ${source.now} AND (mv.valid_until IS NULL OR mv.valid_until > ${source.now})
      AND o.content = mine.content
    ORDER BY o.version_id
    FOR UPDATE OF o`;
}

export async function writeSharedContent(
  tx: Tx,
  source: ShareSource,
  offers: readonly SharedOffer[],
): Promise<void> {
  for (const offer of offers) {
    await tx.digitalOffer.update({
      where: { versionId: offer.versionId },
      data: { content: source.content, approvedById: source.staffId },
    });
    await writeAudit(tx, {
      clubId: source.clubId,
      entityType: "digital_offer",
      entityId: offer.versionId,
      action: "online.offer.updated",
      fromState: null,
      toState: null,
      actor: source.actor,
      data: { staffId: source.staffId, sharedFromVersionId: source.versionId },
      at: source.now,
    });
  }
}
