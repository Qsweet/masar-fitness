"use client";

import type { ReactNode } from "react";

interface WhatsappTextLinkProps {
  /** رابط المحادثة بلا نص. */
  readonly href: string;
  readonly text: string;
  readonly className: string;
  readonly children: ReactNode;
}

/**
 * واتساب برسالة فيها بيانات الزائر (القرار 216): الرابط في الصفحة بلا نص، لأن وسوم القياس تقرأ عنوان كل رابط
 * خارجي يُنقر، والنص يُضاف لحظة النقر وحدها.
 */
export function WhatsappTextLink({ href, text, className, children }: WhatsappTextLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={(event) => {
        event.preventDefault();
        const url = new URL(href);
        url.searchParams.set("text", text);
        window.open(url, "_blank", "noopener,noreferrer");
      }}
    >
      {children}
    </a>
  );
}
