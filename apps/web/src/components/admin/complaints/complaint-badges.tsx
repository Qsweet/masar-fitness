import type { ComplaintPriority, ComplaintStatus } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { Badge, type Tone } from "../ui/kit";

const STATUS_TONES: Readonly<Record<ComplaintStatus, Tone>> = {
  new: "accent",
  in_review: "info",
  in_progress: "info",
  resolved: "success",
  closed: "neutral",
};

const PRIORITY_TONES: Readonly<Record<ComplaintPriority, Tone>> = {
  low: "neutral",
  normal: "neutral",
  high: "warning",
  urgent: "danger",
};

interface BadgeProps {
  readonly text: AdminDictionary["complaints"];
}

/** الحالة، ومعها علامة تجاوز مدة الرد (القرار 185). */
export function StatusBadge({
  status,
  overdue,
  text,
}: BadgeProps & { readonly status: ComplaintStatus; readonly overdue: boolean }) {
  return (
    <>
      <Badge tone={STATUS_TONES[status]}>{text.statuses[status]}</Badge>
      {overdue ? <Badge tone="danger">{text.overdue}</Badge> : null}
    </>
  );
}

export function PriorityBadge({
  priority,
  text,
}: BadgeProps & { readonly priority: ComplaintPriority }) {
  return <Badge tone={PRIORITY_TONES[priority]}>{text.priorities[priority]}</Badge>;
}
