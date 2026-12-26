import type { AdminMembershipView } from "@masar/db";
import type { PlainDate } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { formatPlainDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatMonths, formatPassDays } from "@/i18n/format";

/** نصوص اشتراك واحد في اللوحة: المدة بما أُضيف إليها، والتاريخان أو سبب غيابهما. */
export function membershipText(membership: AdminMembershipView, sales: AdminDictionary["sales"]) {
  const text = sales.orders.detail;
  const { bonusMonths, carriedDays, hold, activationDue } = membership;
  const missing =
    hold === null
      ? activationDue
        ? text.membershipActivationDue
        : text.membershipUnscheduled
      : text.membershipHolds[hold];
  const day = (date: PlainDate | null) => (date === null ? missing : formatPlainDay(date));
  const parts = [
    membership.paidDays > 0
      ? formatPassDays(membership.paidDays, "ar")
      : formatMonths(membership.paidMonths, "ar"),
    bonusMonths === 0 ? "" : fill(text.bonus, { bonus: formatMonths(bonusMonths, "ar") }),
    carriedDays === 0 ? "" : fill(text.carriedDays, { days: String(carriedDays) }),
  ];
  return {
    months: parts.filter((part) => part !== "").join(" "),
    starts: day(membership.startsOn),
    ends: day(membership.endsOn),
  };
}
