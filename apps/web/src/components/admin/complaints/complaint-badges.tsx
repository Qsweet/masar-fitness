import {
  isComplaintOverdue,
  isComplaintUnanswered,
  type ComplaintClock,
  type ComplaintPriority,
  type ComplaintStatus,
} from "@masar/domain";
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

/** الحالة، ومعها علامة تجاوز مدة الرد أو الانتهاء بلا رد (القرار 185). */
export function StatusBadge({
  complaint,
  now,
  text,
}: BadgeProps & { readonly complaint: ComplaintClock; readonly now: Date }) {
  const { status } = complaint;
  return (
    <>
      <Badge tone={STATUS_TONES[status]}>{text.statuses[status]}</Badge>
      {isComplaintOverdue(complaint, now) ? <Badge tone="danger">{text.overdue}</Badge> : null}
      {isComplaintUnanswered(complaint) ? <Badge tone="warning">{text.unanswered}</Badge> : null}
    </>
  );
}

export function PriorityBadge({
  priority,
  text,
}: BadgeProps & { readonly priority: ComplaintPriority }) {
  return <Badge tone={PRIORITY_TONES[priority]}>{text.priorities[priority]}</Badge>;
}
