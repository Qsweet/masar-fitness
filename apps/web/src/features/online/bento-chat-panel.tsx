import Link from "next/link";
import Image from "next/image";
import { Icon } from "@/components/ui/icon";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { submitCoachQuestionAction } from "@/server/online/engagement-actions";
import styles from "./bento-today-dashboard.module.css";
import { MemberForm } from "./member-form";

const MAX_CHAT_CASES = 2;

function ChatMediaPreview() {
  return (
    <div className={styles.chatMediaRow}>
      <Link href="/online/workout" className={styles.chatThumb}>
        <Image
          src="/online/member-row.png"
          alt="معاينة التمرين"
          width={320}
          height={200}
          className={styles.chatThumbImg}
        />
        <span className={styles.chatThumbTag}>تمارينك</span>
      </Link>
      <Link href="/online/plan" className={styles.chatThumb}>
        <Image
          src="/online/yalla-start-table.webp"
          alt="معاينة الوجبات"
          width={320}
          height={200}
          className={styles.chatThumbImg}
        />
        <span className={styles.chatThumbTag}>وجباتك اليومية</span>
      </Link>
    </div>
  );
}

function ChatComposerForm() {
  return (
    <MemberForm action={submitCoachQuestionAction} className={styles.chatComposer}>
      <input
        type="text"
        aria-label="رسالة للمدرب"
        name="question"
        minLength={4}
        maxLength={500}
        placeholder="اكتب رسالة للمدرب..."
        className={styles.chatInput}
        required
      />
      <button type="submit" className={styles.chatSendBtn} aria-label="إرسال للمدرب">
        <Icon name="arrow" />
      </button>
    </MemberForm>
  );
}

export function BentoChatPanel({
  memberName,
  cases,
}: {
  readonly memberName: string;
  readonly cases: EngagementSnapshot["cases"];
}) {
  const recent = cases.slice(0, MAX_CHAT_CASES);
  return (
    <aside id="member-coach" className={styles.chatCard} aria-label="تواصل مع المختص">
      <div className={styles.chatHeader}>
        <span className={styles.chatIcon} aria-hidden="true">
          <Icon name="headset" />
        </span>
        <div>
          <strong>تواصل مع المختص</strong>
          <span>مدربك · أخصائي التغذية · الدعم الفني</span>
        </div>
        <a className={styles.collapseChat} href="#today-summary" aria-label="إغلاق المحادثة">
          <Icon name="close" />
        </a>
      </div>
      <div className={styles.chatThread}>
        <div className={styles.bubbleCoach}>
          <p>
            مرحباً {memberName} 👋 كيف كان تمرين اليوم؟ أرسل لي سؤالك عن الأداء أو بديل أي وجبة
            وسأتابع معك مباشرة.
          </p>
          <span className={styles.bubbleTime}>المدرب المختص</span>
        </div>
        <ChatMediaPreview />
        {recent.map((c) => (
          <div key={c.id} className={styles.chatThread}>
            <div className={styles.bubbleMember}>
              <p>{c.question}</p>
              <span className={styles.bubbleTime} dir="ltr">
                {c.createdOn}
              </span>
            </div>
            {c.status === "answered" && c.answer && (
              <div className={styles.bubbleCoach}>
                <p>{c.answer}</p>
                <span className={styles.bubbleTime}>رد المدرب المعتمد ✓</span>
              </div>
            )}
          </div>
        ))}
      </div>
      <ChatComposerForm />
    </aside>
  );
}
