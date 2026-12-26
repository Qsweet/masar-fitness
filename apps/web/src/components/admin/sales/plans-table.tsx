import type { CatalogProductRow } from "@masar/db";
import { planPath } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatMonths, formatNumber } from "@/i18n/format";
import { durationLabel } from "@/server/admin/sales/catalog-view";
import { alignColumns, Cell, DataTable, RowLink } from "../ui/data-table";
import { Badge } from "../ui/kit";
import { ProductStatusBadge } from "./catalog-parts";
import type { AdminOfferView } from "@/server/admin/sales/listing-view";
import { OfferAmount } from "./offer-amount";
import styles from "./sales.module.css";

interface PlansTableProps {
  readonly rows: readonly CatalogProductRow[];
  readonly sales: AdminDictionary["sales"];
  /** معرّف الباقة التي تحمل شارة «الأكثر قيمة» في الموقع الآن (محسوبة). */
  readonly bestSlug: string | undefined;
  readonly caption: string;
  /** السعر بعد العرض التلقائي الساري لكل منتج يُباع الآن وله عرض (القرار 167)، بمعرّف المنتج. */
  readonly offers: ReadonlyMap<string, AdminOfferView>;
}

function durationText(row: CatalogProductRow, text: AdminDictionary["sales"]["plans"]): string {
  const version = row.currentVersion;
  if (row.kind !== "membership" && (version?.durationMonths ?? null) === null) {
    return "—";
  }
  const paid = durationLabel(version, text);
  const bonus = version?.bonusMonths ?? 0;
  return bonus === 0 ? paid : `${paid} + ${formatMonths(bonus, "ar")}`;
}

/**
 * جدول منتجات نوع واحد بكل حالاتها. على الهاتف كل صف سطران: الاسم والحالة، ثم السعر والمدة؛ والباقي في
 * صفحة المنتج.
 */
export function PlansTable({ rows, sales, bestSlug, caption, offers }: PlansTableProps) {
  const text = sales.plans;
  const { columns } = text;
  return (
    <DataTable
      caption={caption}
      columns={alignColumns(columns, ["price", "sold", "sortOrder"])}
      testId="plans-table"
      compact
    >
      {rows.map((row) => (
        <tr key={row.id}>
          <Cell label={columns.name} slot="title">
            <RowLink href={planPath(row.id)} label={fill(text.open, { name: row.name.ar })}>
              {row.name.ar}
            </RowLink>
            {row.tier === null ? null : <span className={styles.sub}>{row.tier.ar}</span>}
            {row.slug === bestSlug ? (
              <span className={styles.inlineBadge}>
                <Badge tone="accent">{text.bestValue}</Badge>
              </span>
            ) : null}
          </Cell>
          <Cell label={columns.price} slot="value" align="numeric">
            {row.currentVersion === null ? (
              text.noVersion
            ) : (
              <OfferAmount value={row.currentVersion.price} offer={offers.get(row.id)} />
            )}
          </Cell>
          <Cell label={columns.duration} slot="meta" muted nowrap>
            {durationText(row, text)}
          </Cell>
          <Cell label={columns.status} slot="badge">
            <ProductStatusBadge status={row.status} statuses={sales.statuses} />
          </Cell>
          <Cell label={columns.sellable} muted nowrap>
            {row.sellable ? text.sellable : text.notSellable}
          </Cell>
          <Cell label={columns.sold} align="numeric" muted>
            {formatNumber(row.soldItems)}
          </Cell>
          <Cell label={columns.sortOrder} align="numeric" muted>
            {formatNumber(row.sortOrder)}
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}
