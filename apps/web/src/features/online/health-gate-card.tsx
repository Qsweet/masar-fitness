import type { HealthClearance } from "@masar/domain";
import Link from "next/link";
import { healthGateText as t } from "@/i18n/dictionaries/health-screening-ar";
import { Card } from "./frame";
import { SURVEY_PATH } from "./survey-flow";
import { SupportLink } from "./support-link";

/** يحل محل محتوى التمرين ما دامت البوابة مغلقة، ويقول ما المطلوب. المنع نفسه على الخادم. */
export function HealthGateCard({
  clearance,
  surveyPath = SURVEY_PATH,
}: {
  readonly clearance: Exclude<HealthClearance, "cleared">;
  readonly surveyPath?: string;
}) {
  const isIncomplete = clearance === "incomplete";
  return (
    <Card title={t.title}>
      <p role="status">{isIncomplete ? t.incomplete : t.review}</p>
      <div className="mo-actions">
        {isIncomplete ? (
          <Link className="mo-primary" href={surveyPath}>
            {t.incompleteAction}
          </Link>
        ) : (
          <Link className="mo-secondary" href={`${surveyPath}/finish?from=review`}>
            {t.updateAction}
          </Link>
        )}
        <SupportLink />
      </div>
    </Card>
  );
}
