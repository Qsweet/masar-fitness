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

function FreezeCard({ freeze }: { readonly freeze: FreezeRequestMeta | undefined }) {
  const isFrozen = freeze?.status === "active";
  return (
    <Card title="تجميد الاشتراك مؤقتاً (عند السفر أو الإجازة)">
      {isFrozen ? (
        <div className="mo-stack">
          <p className="mo-meta">
            اشتراكك مجمّد مؤقتاً لمدة <strong>{freeze.days} يوماً</strong> ({freeze.reasonAr}) منذ{" "}
            <span dir="ltr">{freeze.requestedAtIso.slice(0, ISO_DATE_LEN)}</span>.
          </p>
          <form action={toggleSubscriptionFreezeAction}>
            <input type="hidden" name="mode" value="resume" />
            <button className="mo-primary">استئناف اشتراكي الآن ←</button>
          </form>
        </div>
      ) : (
        <form action={toggleSubscriptionFreezeAction} className="mo-form">
          <input type="hidden" name="mode" value="freeze" />
          <p className="mo-meta">
            مسافر أو مشغول هالأسبوع؟ جمّد اشتراكك بضغطة زر وارجع متى ما جهزت بدون ما يضيع عليك
            يوم واحد.
          </p>
          <label>
            مدة التجميد المؤقت
            <select name="days" defaultValue="7">
              <option value="7">7 أيام (أسبوع واحد)</option>
              <option value="14">14 يوماً (أسبوعان)</option>
            </select>
          </label>
          <label>
            السبب (اختياري)
            <select name="reasonAr" defaultValue="سفر أو إجازة">
              <option value="سفر أو إجازة">سفر أو إجازة</option>
              <option value="انشغال عمل أو دراسة">انشغال عمل أو دراسة</option>
              <option value="راحة أو تعافٍ صحي">راحة أو تعافٍ صحي</option>
            </select>
          </label>
          <button className="mo-secondary">تفعيل التجميد المؤقت</button>
        </form>
      )}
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
          <p className="mo-meta">
            من 1 إلى 10، كم احتمال توصي ببرنامج يلا ستارت لصديقك أو قريبك؟
          </p>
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
            <input
              name="noteAr"
              maxLength={400}
              placeholder="وش أكثر شي عجبك أو ودك نضيفه لك؟"
            />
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
