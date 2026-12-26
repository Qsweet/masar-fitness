import { online as t } from "@/i18n/dictionaries/online-ar";
import { periodText } from "@/i18n/dictionaries/online-period-ar";
import { Activation } from "./activation";
import { Card } from "./frame";

/** صفحة رابط البريد. `joining`: يلزم رضا صاحبه بجمع مشترياته المنتهية (القرار 180). */
export function ActivationCard({ joining }: { readonly joining: boolean }) {
  return (
    <div className="mo-narrow">
      <Card level={1} title={t.authHeading}>
        {joining ? (
          <Activation label={periodText.joinNow} join={periodText.joinNote} />
        ) : (
          <Activation label={t.enter} join={null} />
        )}
      </Card>
    </div>
  );
}
