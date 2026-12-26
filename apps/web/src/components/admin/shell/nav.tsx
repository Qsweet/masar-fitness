"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { AdminIcon } from "../admin-icon";
import { CURRENT_LINK_SELECTOR } from "./attributes";
import { useNavFolds } from "./nav-folds-store";
import type { NavGroup, NavKey } from "./nav-model";
import { isCurrentSection } from "./nav-paths";
import foldStyles from "./nav-folds.module.css";
import styles from "./sidebar.module.css";

interface AdminNavProps {
  /** اسم التنقل لقارئ الشاشة (يختلف بين الشريط الجانبي والدرج). */
  readonly label: string;
  readonly groups: readonly NavGroup[];
  /** عدّادات بعض الأقسام، مرسومة على الخادم؛ تصف الرابط ولا تدخل اسمه. */
  readonly counts?: Readonly<Partial<Record<NavKey, ReactNode>>>;
  /** كوكي المجموعات المطوية كما وصل الخادم، ليرسمها كما تُركت. الدرج المخفي يقرؤه في المتصفح. */
  readonly folds?: string;
}

interface GroupProps {
  readonly group: NavGroup;
  readonly baseId: string;
  readonly pathname: string;
  readonly folded: boolean;
  readonly onToggle: () => void;
  readonly counts: Readonly<Partial<Record<NavKey, ReactNode>>>;
}

/**
 * مجموعة أقسام بعنوان يطويها ويبسطها (زر بـ`aria-expanded`). المطوية تُبقي القسم الحالي وحده
 * ظاهرًا، وباقي روابطها خارج العرض وترتيب المفاتيح.
 */
function NavGroupSection({ group, baseId, pathname, folded, onToggle, counts }: GroupProps) {
  const listId = `${baseId}-list-${group.id}`;
  return (
    <div className={styles.group}>
      <button
        type="button"
        id={`${baseId}-${group.id}`}
        className={foldStyles.toggle}
        aria-expanded={!folded}
        aria-controls={listId}
        onClick={onToggle}
      >
        {group.label}
        <AdminIcon name="chevron" />
      </button>
      <ul id={listId} className={styles.group} aria-labelledby={`${baseId}-${group.id}`}>
        {group.items.map((item) => {
          const count = counts[item.key];
          const countId = `${baseId}-count-${item.key}`;
          const current = isCurrentSection(pathname, item.href);
          return (
            <li
              key={item.href}
              className={cx(styles.item, folded && !current && foldStyles.folded)}
            >
              <Link
                href={item.href}
                prefetch={false}
                aria-current={current ? "page" : undefined}
                aria-describedby={count === undefined ? undefined : countId}
                className={styles.navLink}
              >
                <AdminIcon name={item.icon} />
                <span className={styles.navText}>{item.label}</span>
              </Link>
              {count === undefined ? null : <span id={countId}>{count}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** أقسام اللوحة المتاحة لهذا الموظف في مجموعاتها (تُحسب على الخادم من صلاحياته). */
export function AdminNav({ label, groups, counts = {}, folds: initialFolds = "" }: AdminNavProps) {
  const pathname = usePathname();
  const id = useId();
  const nav = useRef<HTMLElement>(null);
  const { folds, toggle } = useNavFolds(initialFolds);
  // القسم الحالي تحت حد التمرير (شاشة قصيرة، أو فتح الصفحة برابطها): يُمرَّر إليه الشريط وحده
  useEffect(() => {
    nav.current?.querySelector(CURRENT_LINK_SELECTOR)?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  return (
    <nav ref={nav} aria-label={label} className={styles.nav}>
      {groups.map((group) => (
        <NavGroupSection
          key={group.id}
          group={group}
          baseId={id}
          pathname={pathname}
          folded={folds.has(group.id)}
          onToggle={() => {
            toggle(group.id);
          }}
          counts={counts}
        />
      ))}
    </nav>
  );
}
