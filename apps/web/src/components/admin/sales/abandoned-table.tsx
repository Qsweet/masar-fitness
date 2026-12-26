import { orderPath } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import type { AbandonedRow } from "@/server/admin/sales/abandoned";
import { alignColumns, Cell, DataTable, RowLink } from "../ui/data-table";
import { Ltr } from "../ui/kit";
import { AbandonedActions } from "./abandoned-actions";
import { Amount, OrderStatusBadge, When } from "./order-parts";
import styles from "./sales.module.css";

interface AbandonedTableProps {
  readonly rows: readonly AbandonedRow[];
  readonly sales: AdminDictionary["sales"];
  readonly now: Date;
  readonly timezone: string;
}

/**
 * جدول السلال المتروكة بلغة جدول الطلبات نفسها، والجوال المقنَّع تحت اسم العميل، وحال المتابعة تحت حالة
 * الطلب. على الهاتف كل صف سطران: المرجع والعميل والحالة، ثم الإجمالي والوقت، وتحتهما زرّا المتابعة.
 */
export function AbandonedTable({ rows, sales, now, timezone }: AbandonedTableProps) {
  const text = sales.abandoned;
  const { columns } = text;
  return (
    <DataTable
      caption={text.title}
      columns={alignColumns(columns, ["total"])}
      actionsLabel={text.actionsLabel}
      testId="abandoned-table"
      compact
      wide
      sticky
    >
      {rows.map((row) => (
        <tr key={row.id}>
          <Cell label={columns.reference} slot="title" nowrap>
            <RowLink
              href={orderPath(row.id)}
              label={fill(sales.orders.open, { reference: row.reference })}
            >
              <Ltr>{row.reference}</Ltr>
            </RowLink>
          </Cell>
          <Cell label={columns.customer} slot="aside" nowrap>
            {row.customerName}
            <span className={styles.sub}>
              <Ltr>{row.maskedPhone}</Ltr>
            </span>
          </Cell>
          <Cell label={columns.item}>{row.itemName ?? "—"}</Cell>
          <Cell label={columns.status} slot="badge">
            <OrderStatusBadge status={row.status} statuses={sales.statuses} />
            <span className={styles.sub}>
              {row.followedUp ? text.followUp.done : text.followUp.waiting}
            </span>
          </Cell>
          <Cell label={columns.total} slot="value" align="numeric">
            <Amount value={row.total} />
          </Cell>
          <Cell label={columns.created} slot="meta" muted nowrap>
            <When at={row.createdAt} now={now} timezone={timezone} />
          </Cell>
          <Cell label="" slot="actions">
            <AbandonedActions
              orderId={row.id}
              reference={row.reference}
              followedUp={row.followedUp}
              text={text}
            />
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}
