import styles from "./session-track.module.css";

interface SessionTrackProps {
  readonly paid: number;
  readonly free: number;
  readonly paidText: string;
  readonly freeText: string;
}

/**
 * حصص الباقة كخط المضمار في الشعار: شرطة لكل حصة، عشر في الصف، والمجانية بالأصفر في آخرها. يكبر بكبر
 * الباقة فتُقارن بالنظر. للعين فقط: العدد كاملًا نصٌّ في البطاقة لقارئ الشاشة.
 */
export function SessionTrack({ paid, free, paidText, freeText }: SessionTrackProps) {
  return (
    <div className={styles.wrap} aria-hidden="true">
      <div className={styles.track}>
        {Array.from({ length: paid + free }, (_, index) => (
          <span key={index} data-free={index >= paid ? "" : undefined} />
        ))}
      </div>
      {free === 0 ? null : (
        <p className={styles.key}>
          <span>{paidText}</span>
          <strong>+ {freeText}</strong>
        </p>
      )}
    </div>
  );
}
