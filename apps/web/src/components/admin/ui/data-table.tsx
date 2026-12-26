import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import cardStyles from "./table-card.module.css";
import styles from "./table.module.css";

type Align = "end" | "numeric";

/** عمود باسمه، أو باسمه ومحاذاته (الأرقام في جهة النهاية رأسًا وخلايا). */
export type Column = string | { readonly label: string; readonly align: Align };

/** أعمدة من قاموس بترتيبه، والمفاتيح الرقمية محاذاة في جهة النهاية. */
export function alignColumns(
  columns: Readonly<Record<string, string>>,
  numeric: readonly string[],
): Column[] {
  return Object.entries(columns).map(([key, label]) =>
    numeric.includes(key) ? { label, align: "numeric" } : label,
  );
}

function columnLabel(column: Column): string {
  return typeof column === "string" ? column : column.label;
}

function columnAlign(column: Column): Align | undefined {
  return typeof column === "string" ? undefined : column.align;
}

interface DataTableProps {
  /** اسم الجدول لقارئ الشاشة. */
  readonly caption: string;
  readonly columns: readonly Column[];
  /** عمود أخير لأفعال الصف، برأس مخفي بصريًا. */
  readonly actionsLabel?: string;
  readonly testId?: string;
  /**
   * في الحاوية الضيقة (الهاتف، والجدول الذي لا تسعه بطاقته تحت 1280): الصف سطران مضغوطان بدل بطاقة
   * بتسميات. الخلايا تأخذ مواضعها بـ`slot`، وما لا موضع له يختفي هناك (يبقى في صفحة التفصيل).
   */
  readonly compact?: boolean;
  /** جدول أعمدته كثيرة لا يسعه إلا عرض الصفحة عند 1280: يصير صفوفًا في كل حاوية أضيق من ذلك. */
  readonly wide?: boolean;
  /**
   * جدول داخل العمود الرئيسي لصفحة تفصيل (بجانبه عمود ثابت): متى ضاقت حاويته عنه على الشاشة
   * الواسعة يصير بطاقة بتسميات تُبقي كل الأعمدة، بدل أن يُمرَّر أفقيًا داخل بطاقته.
   */
  readonly column?: boolean;
  /** جدول الصفحة كلها: رأسه يلتصق تحت الشريط العلوي على الشاشة الواسعة. */
  readonly sticky?: boolean;
  readonly children: ReactNode;
}

/**
 * جدول بيانات v2 (ADMIN_REDESIGN §6.1): رأس لاصق تحت الشريط العلوي على الشاشة الواسعة، وخطوط شعرية،
 * وارتفاع صف من رمز الكثافة، والأرقام جدولية في جهة النهاية، والصف كله رابط حين فيه `RowLink`.
 */
export function DataTable({
  caption,
  columns,
  actionsLabel,
  testId,
  compact,
  wide,
  sticky,
  column,
  children,
}: DataTableProps) {
  return (
    <div
      className={cx(
        styles.wrap,
        sticky === true && styles.sticky,
        wide === true && styles.wide,
        column === true && styles.column,
      )}
    >
      <table className={cx(styles.table, compact === true && styles.compact)} data-testid={testId}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const align = columnAlign(column);
              return (
                <th
                  key={columnLabel(column)}
                  scope="col"
                  className={align === undefined ? undefined : styles[align]}
                >
                  {columnLabel(column)}
                </th>
              );
            })}
            {actionsLabel === undefined ? null : (
              <th scope="col">
                <span className="sr-only">{actionsLabel}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

interface CellProps {
  /** تسمية العمود: تظهر بجانب القيمة حين يصير الصف بطاقة في الحاوية الضيقة. فارغة لخلية الأفعال. */
  readonly label: string;
  readonly align?: "end" | "numeric";
  readonly nowrap?: boolean;
  readonly muted?: boolean;
  readonly strong?: boolean;
  /**
   * موضع الخلية في الصف المضغوط: العنوان والشارة في السطر الأول وبينهما `aside`، والقيمة
   * و`meta` في الثاني، و`actions` سطر ثالث بعرض الصف.
   */
  readonly slot?: CellSlot;
  readonly children: ReactNode;
}

export type CellSlot = "title" | "aside" | "badge" | "value" | "meta" | "actions";

export function Cell({ label, align, nowrap, muted, strong, slot, children }: CellProps) {
  return (
    <td
      data-label={label}
      data-slot={slot}
      className={cx(
        align !== undefined && styles[align],
        nowrap === true && styles.nowrap,
        muted === true && styles.mutedCell,
        strong === true && styles.strongCell,
      )}
    >
      {/* عنصر واحد: في بطاقة الصف الخلية صف «تسمية ← قيمة»، والقيمة لا تتفرق أجزاؤها */}
      <span>{children}</span>
    </td>
  );
}

interface RowLinkProps {
  readonly href: string;
  /** اسم الرابط لقارئ الشاشة («افتح الطلب MSR-…»). */
  readonly label: string;
  readonly children: ReactNode;
}

/**
 * رابط الصف: نصه في خليته الأولى، ومساحة نقره تمتد على الصف كله (طبقة شفافة فوق الصف). بقية الأزرار
 * والروابط في الصف فوقها، فتبقى تعمل. بلا JavaScript.
 */
export function RowLink({ href, label, children }: RowLinkProps) {
  return (
    <Link href={href} prefetch={false} className={styles.rowLink} aria-label={label}>
      {children}
    </Link>
  );
}

interface TableCardProps {
  /** عنوان البطاقة حين لا يكون الجدول محتوى الصفحة كله (طلبات العميل). */
  readonly title?: string;
  /** شريط الأدوات فوق الجدول (بحث، تصفية). */
  readonly toolbar?: ReactNode;
  /** أسفل الجدول (الترقيم). */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

/** بطاقة الجدول: شريط الأدوات ثم الجدول أو حالته الفارغة ثم الترقيم، بخطوط شعرية بينها. */
export function TableCard({ title, toolbar, footer, children }: TableCardProps) {
  return (
    <section className={cardStyles.card}>
      {title === undefined ? null : <h2 className={cardStyles.title}>{title}</h2>}
      {toolbar === undefined ? null : <div className={cardStyles.toolbar}>{toolbar}</div>}
      {children}
      {footer === undefined ? null : <div className={cardStyles.footer}>{footer}</div>}
    </section>
  );
}

export { styles as tableStyles };
