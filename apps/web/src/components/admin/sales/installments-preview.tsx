import { money } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber, moneyText } from "@/i18n/format";
import type { InstallmentPreview } from "@/server/admin/sales/installments";
import { Cell, DataTable } from "../ui/data-table";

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

/** صف لكل باقة وتكرار: ما يدفعه العميل ومتى ينتهي. */
export function InstallmentsPreview({ previews, text }: InstallmentsPreviewProps) {
  const { columns } = text;
  if (previews.length === 0) {
    return <p>{text.empty}</p>;
  }
  return (
    <DataTable
      caption={text.caption}
      columns={Object.values(columns)}
      testId="installments-preview"
    >
      {previews.map((preview) => (
        <tr key={`${preview.plan.slug}-${preview.frequency}`}>
          <Cell label={columns.plan} strong>
            {preview.plan.name.ar}
          </Cell>
          <Cell label={columns.frequency}>{text.frequency[preview.frequency]}</Cell>
          <Cell label={columns.first}>
            <bdi>{riyals(preview.schedule[0]?.amountMinor ?? 0)}</bdi>
          </Cell>
          <Cell label={columns.rest}>
            <bdi>{restText(preview, text)}</bdi>
          </Cell>
          <Cell label={columns.last}>
            {fill(text.last, { days: formatNumber(preview.schedule.at(-1)?.dueAfterDays ?? 0) })}
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}
