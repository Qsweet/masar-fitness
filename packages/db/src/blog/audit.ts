import { writeAudit, type AuditValue, type StaffAuditActor } from "../commerce/audit";
import type { Tx } from "../commerce/transaction";

/** أحداث المدونة في `audit_logs` (القرار 121). الأسماء ثابتة: تُترجم في اللوحة. بلا نصوص ولا أسماء. */
export const BLOG_AUDIT_ACTIONS = [
  "blog_article_created",
  "blog_article_imported",
  "blog_version_saved",
  "blog_reference_verified",
  "blog_submitted",
  "blog_reviewed",
  "blog_published",
  "blog_archived",
  "blog_restored",
  "blog_rereview_requested",
  "person_created",
  "person_updated",
  "generation_settings_updated",
  "generation_topic_added",
  "generation_topic_archived",
  "generation_topic_requeued",
  "generation_run_started",
  "generation_draft_created",
] as const;
export type BlogAuditAction = (typeof BLOG_AUDIT_ACTIONS)[number];

export interface BlogAuditEntry {
  readonly clubId: string;
  readonly entityType: "blog_article" | "person" | "content_generation";
  readonly entityId: string;
  readonly action: BlogAuditAction;
  readonly fromState?: string | null;
  readonly toState?: string | null;
  readonly actor: StaffAuditActor | "system";
  readonly data?: Readonly<Record<string, AuditValue>>;
  readonly at: Date;
}

export function writeBlogAudit(tx: Tx, entry: BlogAuditEntry): Promise<void> {
  return writeAudit(tx, {
    clubId: entry.clubId,
    entityType: entry.entityType,
    entityId: entry.entityId,
    action: entry.action,
    fromState: entry.fromState ?? null,
    toState: entry.toState ?? null,
    actor: entry.actor,
    data: entry.data ?? {},
    at: entry.at,
  });
}
