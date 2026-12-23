import type { HealthClearance } from "@masar/domain";
import Link from "next/link";
import { healthGateText as t } from "@/i18n/dictionaries/health-screening-ar";
import { Card } from "./frame";
import { SupportLink } from "./support-link";

const SAFETY_STAGE_PATH = "/online/survey/finish?from=review";

/** يحل محل محتوى التمرين ما دامت البوابة مغلقة، ويقول ما المطلوب. المنع نفسه على الخادم. */
export function HealthGateCard({
  clearance,
}: {
  readonly clearance: Exclude<HealthClearance, "cleared">;
}) {
  const isIncomplete = clearance === "incomplete";
  return (
    <Card title={t.title}>
      <p role="status">{isIncomplete ? t.incomplete : t.review}</p>
      <div className="mo-actions">
        {isIncomplete ? (
          <Link className="mo-primary" href="/online/survey">
            {t.incompleteAction}
          </Link>
        ) : (
          <Link className="mo-secondary" href={SAFETY_STAGE_PATH}>
            {t.updateAction}
          </Link>
        )}
        <SupportLink />
      </div>
    </Card>
  );
}
