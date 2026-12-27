import "server-only";
import { notFound } from "next/navigation";
import { getEnv } from "../env";

/** هل الشكاوى والاقتراحات مفتوحة في هذا النشر (القرار 185)؟ مغلقة افتراضيًا (`COMPLAINTS_ENABLED`). */
export function isComplaintsEnabled(): boolean {
  return getEnv().COMPLAINTS_ENABLED;
}

/** حارس كل صفحة وكل Server Action للشكاوى: والعلم مغلق يرجع 404 قبل أي قراءة أو كتابة. */
export function requireComplaints(): void {
  if (!isComplaintsEnabled()) {
    notFound();
  }
}
