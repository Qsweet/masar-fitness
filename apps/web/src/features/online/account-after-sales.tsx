import { MemberReferralCard } from "@/components/account/member-referral-card";
import {
  submitNpsFeedbackAction,
  toggleSubscriptionFreezeAction,
} from "@/server/online/after-sales-actions";
import type { FreezeRequestMeta, NpsFeedbackMeta } from "@/server/online/portal";
import { Card } from "./frame";
import styles from "./account-luxury.module.css";

const MAX_NPS = 10;
const NPS_CHOICES = Array.from({ length: MAX_NPS }, (_, idx) => idx + 1);
const ISO_DATE_LEN = 10;

/**
 * التجميد الجديد موقوف (القرار 138): الطلب كان يُكتب في الملف فقط، فلا يُمدَّد الاشتراك ولا يُحجب الوصول،
 * ويخسر المشترك أيام تجميده خلافًا لما وُعد به. تبقى البطاقة لمن جمّد سابقًا وحده ليستأنف.
 */
function FreezeCard({ freeze }: { readonly freeze: FreezeRequestMeta | undefined }) {
  if (freeze?.status !== "active") return null;
  return (
    <Card title="اشتراكك مجمّد مؤقتاً">
      <div className="mo-stack">
        <p className="mo-meta">
          سجّلنا طلب تجميد لمدة <strong>{freeze.days} يوماً</strong> ({freeze.reasonAr}) منذ{" "}
          <span dir="ltr">{freeze.requestedAtIso.slice(0, ISO_DATE_LEN)}</span>.
        </p>
        <form action={toggleSubscriptionFreezeAction}>
          <input type="hidden" name="mode" value="resume" />
          <button className="mo-primary">استئناف اشتراكي الآن ←</button>
        </form>
      </div>
    </Card>
  );
}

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
  feedback,
  reference,
}: {
  readonly freeze: FreezeRequestMeta | undefined;
  readonly feedback: NpsFeedbackMeta | undefined;
  readonly reference: string;
}) {
  return (
    <>
      <MemberReferralCard referenceCode={reference} targetPath="/online" />
      <FreezeCard freeze={freeze} />
      <NpsCard feedback={feedback} />
    </>
  );
}
