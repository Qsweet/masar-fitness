import type { PartnerActionFeedback } from "@/server/admin/actions/partners";
import styles from "./partner-admin.module.css";

export function FeedbackBanner({ feedback }: { readonly feedback: PartnerActionFeedback | null }) {
  if (feedback === null) return null;
  return (
    <p className={feedback.ok ? styles.noticeOk : styles.noticeErr} role="status">
      {feedback.message}
    </p>
  );
}
