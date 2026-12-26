"use client";

import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

interface DetailsMenuProps {
  /** محتوى زر الفتح: اسمه وأيقونته. */
  readonly summary: ReactNode;
  readonly className: string | undefined;
  readonly children: ReactNode;
}

/**
 * قائمة الترويسة (الجوال، والخدمات على الشاشة الواسعة): <details> أصلية تعمل بلا JavaScript، وهنا فقط
 * إغلاقها عند اختيار رابط (الانتقال داخل الصفحة لا يعيد إنشاءها) وعند النقر خارجها أو انتقال التركيز منها،
 * وعند Escape مع إرجاع التركيز.
 */
export function DetailsMenu({ summary, className, children }: DetailsMenuProps) {
  const menu = useRef<HTMLDetailsElement>(null);

  function close(): void {
    if (menu.current !== null) {
      menu.current.open = false;
    }
  }

  useEffect(() => {
    const onOutside = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target) === false) {
        menu.current.open = false;
      }
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, []);

  function onClick(event: MouseEvent<HTMLElement>): void {
    if (event.target instanceof Element && event.target.closest("a") !== null) {
      close();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape" && menu.current?.open === true) {
      close();
      menu.current.querySelector("summary")?.focus();
    }
  }

  return (
    <details ref={menu} className={className} onClick={onClick} onKeyDown={onKeyDown}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
