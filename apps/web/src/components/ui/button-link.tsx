import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import styles from "./button.module.css";
import { WhatsappMark } from "./whatsapp-mark";

export type ButtonVariant = "primary" | "outline" | "ink" | "whatsapp";

const WHATSAPP_ORIGIN = "https://wa.me/";

/** رابط يفتح محادثة واتساب: زره أخضر بشعاره دائمًا، والأصفر للشراء وحده (القرار 194). */
export function opensWhatsapp(href: string): boolean {
  return href.startsWith(WHATSAPP_ORIGIN);
}

interface ButtonLinkProps {
  readonly href: string;
  readonly variant?: ButtonVariant;
  /** رابط خارج الموقع (واتساب، الخرائط، الهاتف): وسم a عادي بلا توجيه داخلي. */
  readonly external?: boolean;
  /** بعرض الحاوية كاملًا */
  readonly block?: boolean;
  readonly children: ReactNode;
}

/** يُرجع أصناف الزر لاستعمالها على عنصر آخر (زر حقيقي مثلًا). */
export function buttonClass(variant: ButtonVariant, block = false): string {
  return cx(styles.button, styles[variant], block && styles.block);
}

export function ButtonLink({
  href,
  variant = "primary",
  external = false,
  block = false,
  children,
}: ButtonLinkProps) {
  const whatsapp = external && opensWhatsapp(href);
  const className = buttonClass(whatsapp ? "whatsapp" : variant, block);
  if (external) {
    const isWeb = href.startsWith("https://");
    return (
      <a href={href} rel={isWeb ? "noopener noreferrer" : undefined} className={className}>
        {whatsapp ? <WhatsappMark /> : null}
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
