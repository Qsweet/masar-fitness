import type { ReactNode } from "react";

/**
 * رابط من يلا ستارت إلى صفحة في موقع النادي. تنقل كامل لا `<Link>`: قد يكون النادي على مضيف آخر (القرار
 * 144)، والجلب المسبق عبر المضيفين تمنعه سياسة المحتوى. المسار نسبي، والوسيط يحوّله إلى مضيف النادي.
 */
export function ClubLink({
  path,
  children,
  className,
  newTab = false,
  onClick,
}: {
  readonly path: `/${string}`;
  readonly children: ReactNode;
  readonly className?: string | undefined;
  readonly newTab?: boolean;
  readonly onClick?: () => void;
}) {
  return (
    <a
      href={`/ar${path}`}
      className={className}
      target={newTab ? "_blank" : undefined}
      onClick={onClick}
    >
      {children}
    </a>
  );
}
