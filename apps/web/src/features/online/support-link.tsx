import { online as t } from "@/i18n/dictionaries/online-ar";
import { clubOrigin } from "@/server/public-origin";

export function SupportLink() {
  const support = process.env.ONLINE_SUPPORT_EMAIL;
  return support && /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(support) ? (
    <a className="mo-link" href={`mailto:${support}`}>
      {t.help}
    </a>
  ) : (
    // قسم التواصل في رئيسية النادي، وجذر مضيف يلا ستارت صفحة أخرى
    <a className="mo-link" href={`${clubOrigin()}/#contact`}>
      {t.help}
    </a>
  );
}
