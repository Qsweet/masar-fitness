import "server-only";
import { notFound } from "next/navigation";
import { isServicesEnabled } from "./enabled";

export { isServicesEnabled } from "./enabled";

/** حارس كل صفحة خدمة وكل Server Action لها: والعلم مغلق يرجع 404 قبل أي قراءة أو كتابة. */
export function requireServices(): void {
  if (!isServicesEnabled()) {
    notFound();
  }
}
