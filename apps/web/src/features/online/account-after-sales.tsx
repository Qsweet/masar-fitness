import type { DigitalFreezeFacts } from "@masar/domain";
import { MemberReferralCard } from "@/components/account/member-referral-card";
import { submitNpsFeedbackAction } from "@/server/online/after-sales-actions";
import type { FreezeRequestMeta, NpsFeedbackMeta } from "@/server/online/portal";
import { FreezeSection } from "./account-freeze";
import { Card } from "./frame";
import styles from "./account-luxury.module.css";

const MAX_NPS = 10;
const NPS_CHOICES = Array.from({ length: MAX_NPS }, (_, idx) => idx + 1);
const ISO_DATE_LEN = 10;

function NpsCard({ feedback }: { readonly feedback: NpsFeedbackMeta | undefined }) {
  return (
    <Card title="تقييمك يهمّنا (خدمة ما بعد البيع)">
      {feedback ? (
        <p className="mo-meta">
          شكراً لتقييمك يا بطل! سجّلنا تقييمك (<strong>{feedback.score}/10</strong>) بتاريخ{" "}
          <span dir="ltr">{feedback.submittedAtIso.slice(0, ISO_DATE_LEN)}</span> — فريقنا يقرأ كل
          ملاحظة شخصياً.
        </p>
      ) : (
        <form action={submitNpsFeedbackAction} className="mo-form">
          <p className="mo-meta">من 1 إلى 10، كم احتمال توصي ببرنامج يلا ستارت لصديقك أو قريبك؟</p>
          <label>
            تقييمك السريع
            <select name="score" defaultValue="10" required>
              {NPS_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {n} / 10
                </option>
              ))}
            </select>
          </label>
          <label>
            ملاحظة أو اقتراح لفريقنا (اختياري)
            <input name="noteAr" maxLength={400} placeholder="وش أكثر شي عجبك أو ودك نضيفه لك؟" />
          </label>
          <div className={styles.actionRow}>
            <button className="mo-primary">إرسال التقييم</button>
          </div>
        </form>
      )}
    </Card>
  );
}

export function AccountAfterSales({
  freeze,
  legacyFreeze,
  now,
  feedback,
  reference,
}: {
  readonly freeze: DigitalFreezeFacts | null;
  readonly legacyFreeze: FreezeRequestMeta | undefined;
  readonly now: Date;
  readonly feedback: NpsFeedbackMeta | undefined;
  readonly reference: string;
}) {
  return (
    <>
      <MemberReferralCard referenceCode={reference} targetPath="/online" />
      <FreezeSection freeze={freeze} legacy={legacyFreeze} now={now} />
      <NpsCard feedback={feedback} />
    </>
  );
}
