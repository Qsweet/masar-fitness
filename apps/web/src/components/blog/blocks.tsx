import Link from "next/link";
import type { ReactNode } from "react";
import { onBlock } from "@/content/blog/block-dispatch";
import { isInternalHref } from "@/content/blog/schema";
import type { Article, Block, Segment } from "@/content/blog/types";
import type { Dictionary } from "@/i18n/dictionaries";
import { localizedPath, type Locale } from "@/i18n/locales";
import { Recommendation } from "./recommendation";
import styles from "./article.module.css";
import { FaqBlock, ImageBlock, QuoteBlock } from "./added-blocks";

function SegmentView({ segment, locale }: { readonly segment: Segment; readonly locale: Locale }) {
  if (segment.type === "text") {
    return segment.text;
  }
  if (isInternalHref(segment.href)) {
    return <Link href={localizedPath(locale, segment.href)}>{segment.text}</Link>;
  }
  return (
    <a href={segment.href} rel="noopener noreferrer">
      {segment.text}
    </a>
  );
}

/**
 * الأدوار صريحة على كل جزء: على الشاشة الضيقة يتكدس الجدول بطاقاتٍ بـdisplay:block
 * (article.module.css)، وبعض المتصفحات (Safari مع VoiceOver) تُسقط دلالة الجدول حينها.
 */
function TableView({ block }: { readonly block: Extract<Block, { type: "table" }> }) {
  return (
    <div className={styles.tableScroller}>
      <table className={styles.table} role="table">
        {block.caption === undefined ? null : <caption>{block.caption}</caption>}
        <thead role="rowgroup">
          <tr role="row">
            {block.head.map((cell, index) => (
              <th key={index} scope="col" role="columnheader">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {block.rows.map((row, rowIndex) => (
            <tr key={rowIndex} role="row">
              {row.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row" role="rowheader">
                    {cell}
                  </th>
                ) : (
                  // عنوان العمود يظهر فوق الخلية حين يتكدس الجدول على الشاشة الضيقة (article.module.css)
                  <td key={index} role="cell" data-label={block.head[index]}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Context {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}

function Items({
  items,
  ordered,
}: {
  readonly items: readonly string[];
  readonly ordered: boolean;
}) {
  const children = items.map((item) => <li key={item}>{item}</li>);
  return ordered ? (
    <ol className={styles.steps}>{children}</ol>
  ) : (
    <ul className={styles.list}>{children}</ul>
  );
}

/** كتلة واحدة من جسم المقال. كلها تُعرض على الخادم: كل كلمة في HTML الصفحة، ولا HTML خام. */
export function BlockView({
  block,
  media,
  locale,
  dictionary,
}: { readonly block: Block; readonly media?: Article["media"] } & Context) {
  return onBlock<ReactNode>(block, {
    paragraph: ({ segments }) => (
      <p className={styles.paragraph}>
        {segments.map((segment, index) => (
          <SegmentView key={index} segment={segment} locale={locale} />
        ))}
      </p>
    ),
    list: ({ items }) => <Items items={items} ordered={false} />,
    steps: ({ items }) => <Items items={items} ordered />,
    table: (table) => <TableView block={table} />,
    note: (note) => (
      <aside className={styles.note} aria-label={note.title}>
        <p className={styles.noteTitle}>{note.title}</p>
        <p>{note.text}</p>
      </aside>
    ),
    recommendation: (target) => (
      <Recommendation target={target} locale={locale} dictionary={dictionary} />
    ),
    quote: (quote) => <QuoteBlock block={quote} />,
    faq: (faq) => <FaqBlock block={faq} />,
    image: (image) => <ImageBlock block={image} media={media} />,
  });
}
