import { money } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber, moneyText } from "@/i18n/format";
import type { InstallmentPreview } from "@/server/admin/sales/installments";
import { Facts } from "../ui/kit";

type PreviewText = AdminDictionary["sales"]["installments"]["preview"];

function riyals(amountMinor: number): string {
  return moneyText(money(amountMinor), "ar");
}

function restText({ schedule }: InstallmentPreview, text: PreviewText): string {
  const regular = schedule[1]?.amountMinor ?? 0;
  const last = schedule.at(-1)?.amountMinor ?? 0;
  const count = formatNumber(schedule.length - 1);
  const base = fill(text.rest, { count, amount: riyals(regular) });
  return last === regular ? base : `${base}، ${fill(text.lastAmount, { amount: riyals(last) })}`;
}

interface InstallmentsPreviewProps {
  readonly previews: readonly InstallmentPreview[];
  readonly text: PreviewText;
}

/**
 * سطر لكل باقة وتكرار: ما يدفعه العميل ومتى ينتهي. قائمة لا جدول: تنسيق الجداول مع نموذج الإعدادات في
 * صفحة واحدة يعيد توزيع حزم CSS فيثقل الرئيسية (القرار 140).
 */
export function InstallmentsPreview({ previews, text }: InstallmentsPreviewProps) {
  if (previews.length === 0) {
    return <p>{text.empty}</p>;
  }
  return (
    <div data-testid="installments-preview">
      <Facts
        items={previews.map((preview) => [
          fill(text.row, {
            plan: preview.plan.name.ar,
            frequency: text.frequency[preview.frequency],
          }),
          fill(text.value, {
            first: riyals(preview.schedule[0]?.amountMinor ?? 0),
            rest: restText(preview, text),
            days: formatNumber(preview.schedule.at(-1)?.dueAfterDays ?? 0),
          }),
        ])}
      />
    </div>
  );
}
