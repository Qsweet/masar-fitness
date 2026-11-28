import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import type { SettingStatus, SettingView } from "@/server/admin/content/setting-view";
import { Badge, type Tone } from "../ui/kit";
import styles from "./settings.module.css";

type Text = AdminDictionary["settings"];

const STATUS_TONES: Readonly<Record<SettingStatus, Tone>> = {
  default: "neutral",
  draft: "info",
  published: "success",
};

/** حالة الإعداد في المسودة، وما فيه بانتظار تأكيد المالك، وعلامة المراجعة القانونية. */
export function SettingBadges({ view, text }: { readonly view: SettingView; readonly text: Text }) {
  const legal = view.id.startsWith("legal.");
  return (
    <span className={styles.badges} data-testid={`setting-badges-${view.id}`}>
      <Badge tone={STATUS_TONES[view.status]}>{text.statuses[view.status]}</Badge>
      {view.pending > 0 && !legal ? (
        <Badge tone="warning">
          {fill(text.pendingCount, { count: formatNumber(view.pending) })}
        </Badge>
      ) : null}
      {legal && view.pending > 0 ? <Badge tone="warning">{text.legalReview}</Badge> : null}
      {legal && view.values.published === "" ? <Badge>{text.unpublishedPage}</Badge> : null}
    </span>
  );
}
