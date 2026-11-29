/**
 * قائمة موضوعات خط التوليد (القرار 131): يضيفها المدير ويؤرشفها ويعيدها إلى الانتظار، ويأخذ المخطِّط
 * أعلاها أولوية. لا حذف: الأرشفة. كل تغيير سطر تدقيق بلا نص الموضوع.
 */
import {
  DomainError,
  err,
  isBlogTopic,
  isTopicIntent,
  isTopicLocale,
  isTopicStatus,
  ok,
  type Result,
  type TopicInput,
  type TopicStatus,
} from "@masar/domain";
import type { Db } from "../client";
import { isUniqueViolation } from "../commerce/sql-errors";
import { inTransaction } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { staffActor } from "../staff/audit";
import { writeBlogAudit } from "./audit";

export interface TopicRecord extends TopicInput {
  readonly id: string;
  readonly status: TopicStatus;
  readonly attempts: number;
  readonly articleId: string | null;
  readonly createdAt: Date;
}

type TopicRow = Prisma.ContentTopicGetPayload<object>;

function checked<T>(value: string, valid: (v: unknown) => v is T, column: string): T {
  if (!valid(value)) {
    throw new Error(`content_topics.${column} غير معروف: ${value}`);
  }
  return value;
}

export function topicRecord(row: TopicRow): TopicRecord {
  return {
    id: row.id,
    titleIdea: row.titleIdea,
    intent: checked(row.intent, isTopicIntent, "intent"),
    targetKeyword: row.targetKeyword,
    locale: checked(row.locale, isTopicLocale, "locale"),
    blogTopic: checked(row.blogTopic, isBlogTopic, "blog_topic"),
    priority: row.priority,
    status: checked(row.status, isTopicStatus, "status"),
    attempts: row.attempts,
    articleId: row.articleId,
    createdAt: row.createdAt,
  };
}

const TOPICS_LIMIT = 200;

/** القائمة: في الانتظار أولًا بأولويتها، ثم البقية بالأحدث. */
export async function listTopics(db: Db, clubId: string): Promise<TopicRecord[]> {
  const rows = await db.contentTopic.findMany({
    where: { clubId },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    take: TOPICS_LIMIT,
  });
  const records = rows.map(topicRecord);
  return [
    ...records.filter((topic) => topic.status === "queued"),
    ...records.filter((topic) => topic.status !== "queued"),
  ];
}

export async function nextQueuedTopic(db: Db, clubId: string): Promise<TopicRecord | null> {
  const row = await db.contentTopic.findFirst({
    where: { clubId, status: "queued" },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
  });
  return row === null ? null : topicRecord(row);
}

export async function createTopic(
  db: Db,
  input: {
    readonly clubId: string;
    readonly staffId: string;
    readonly topic: TopicInput;
    readonly now: Date;
  },
): Promise<Result<string, DomainError>> {
  try {
    return await inTransaction(db, async (tx) => {
      const row = await tx.contentTopic.create({
        data: {
          ...input.topic,
          clubId: input.clubId,
          createdBy: input.staffId,
          createdAt: input.now,
          updatedAt: input.now,
        },
        select: { id: true },
      });
      await writeBlogAudit(tx, {
        clubId: input.clubId,
        entityType: "content_generation",
        entityId: row.id,
        action: "generation_topic_added",
        toState: "queued",
        actor: staffActor(input.staffId),
        data: { topic: input.topic.blogTopic, priority: input.topic.priority },
        at: input.now,
      });
      return ok(row.id);
    });
  } catch (error) {
    if (isUniqueViolation(error, "content_topics_club_id_target_keyword_key")) {
      return err(new DomainError("conflict", "editorial.topic.duplicate", { field: "keyword" }));
    }
    throw error;
  }
}

/** الانتقالات اليدوية: أرشفة ما لم يُكتب، وإعادة ما لم يُكتب إلى الانتظار بلا محاولات. */
const MANUAL_TARGETS: Readonly<Record<"archived" | "queued", readonly TopicStatus[]>> = {
  archived: ["queued", "duplicate", "failed"],
  queued: ["duplicate", "failed", "archived"],
};

export async function setTopicStatus(
  db: Db,
  input: {
    readonly clubId: string;
    readonly staffId: string;
    readonly topicId: string;
    readonly to: "archived" | "queued";
    readonly now: Date;
  },
): Promise<Result<TopicStatus, DomainError>> {
  return inTransaction(db, async (tx) => {
    const row = await tx.contentTopic.findFirst({
      where: { id: input.topicId, clubId: input.clubId },
    });
    if (row === null) {
      return err(new DomainError("not_found", "editorial.topic.not_found"));
    }
    const from = topicRecord(row).status;
    if (!MANUAL_TARGETS[input.to].includes(from)) {
      return err(new DomainError("conflict", "editorial.topic.transition"));
    }
    await tx.contentTopic.update({
      where: { id: row.id },
      data: { status: input.to, attempts: 0, updatedAt: input.now },
    });
    await writeBlogAudit(tx, {
      clubId: input.clubId,
      entityType: "content_generation",
      entityId: row.id,
      action: input.to === "archived" ? "generation_topic_archived" : "generation_topic_requeued",
      fromState: from,
      toState: input.to,
      actor: staffActor(input.staffId),
      at: input.now,
    });
    return ok(input.to);
  });
}
