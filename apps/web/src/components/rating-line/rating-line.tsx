import type { RatingLineView } from "@/content/site/rating-line";
import { cx } from "@/lib/cx";

const STAR_PATH =
  "M12 2.5l2.9 6.1 6.6.9-4.8 4.7 1.2 6.6L12 17.6 6.1 20.8l1.2-6.6L2.5 9.5l6.6-.9L12 2.5z";

interface RatingLineProps {
  /** null: المالك لم يفعّل السطر أو رقماه غير صالحين، فلا يُرسم شيء. */
  readonly line: RatingLineView | null;
  readonly className?: string | undefined;
}

/**
 * سطر تقييم Google (القرار 165): سطر هادئ واحد فوق سطح داكن (الواجهة ورأس صفحة الاشتراكات). النجمة زخرفة
 * مخفية عن قارئ الشاشة والمعنى في النص، والسطر كله رابط إلى ملف النادي على Google في لسان جديد. شكله
 * نمط `.rating-line` العام في `app/patterns.css`.
 */
export function RatingLine({ line, className }: RatingLineProps) {
  if (line === null) {
    return null;
  }
  return (
    <p className={cx("rating-line", className)} data-testid="rating-line">
      <a href={line.href} target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d={STAR_PATH} />
        </svg>
        <span>{line.text}</span>
        <span className="sr-only"> {line.newTab}</span>
      </a>
    </p>
  );
}
