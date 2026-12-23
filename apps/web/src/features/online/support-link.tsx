import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";

export function SupportLink() {
  const support = process.env.ONLINE_SUPPORT_EMAIL;
  return support && /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(support) ? (
    <a className="mo-link" href={`mailto:${support}`}>
      {t.help}
    </a>
  ) : (
    <Link className="mo-link" href="/#contact">
      {t.help}
    </Link>
  );
}
