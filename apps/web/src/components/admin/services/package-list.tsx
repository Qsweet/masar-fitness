import type { ServicePackageRow } from "@masar/db";
import type { ServiceCategory } from "@masar/domain";
import Link from "next/link";
import { SERVICE_ROUTES, servicePackagePath } from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";
import { formatAmount } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { termsLine } from "@/server/admin/services/package-view";
import { Badge, ButtonLink, Card, type Tone } from "../ui/kit";
import styles from "./services.module.css";

type Text = AdminDictionary["services"]["packages"];

const TONES: Readonly<Record<ServicePackageRow["status"], Tone>> = {
  active: "success",
  draft: "neutral",
  archived: "warning",
};

export function PackageStatusBadge({
  status,
  text,
}: {
  readonly status: ServicePackageRow["status"];
  readonly text: Text;
}) {
  return <Badge tone={TONES[status]}>{text.status[status]}</Badge>;
}

function PackageItem({ row, text }: { readonly row: ServicePackageRow; readonly text: Text }) {
  return (
    <li className={styles.row}>
      <span className={styles.main}>
        <Link
          href={servicePackagePath(row.id)}
          prefetch={false}
          className={styles.name}
          aria-label={fill(text.openLabel, { name: row.name.ar })}
        >
          {row.name.ar}
        </Link>
        <span className={styles.note}>{termsLine(row, text)}</span>
        <span className={styles.note}>
          {fill(text.sold, { count: formatNumber(row.soldItems) })}
        </span>
      </span>
      {row.current === null ? null : <bdi>{formatAmount(row.current.price)}</bdi>}
      <PackageStatusBadge status={row.status} text={text} />
    </li>
  );
}

/** باقات خدمة واحدة، وزر الإضافة لمن يملكه. */
export function PackageGroup(props: {
  readonly category: ServiceCategory;
  readonly rows: readonly ServicePackageRow[];
  readonly canWrite: boolean;
  readonly services: AdminDictionary["services"];
}) {
  const { category, rows, canWrite, services } = props;
  const text = services.packages;
  const name = services.categories[category];
  return (
    <Card
      title={name}
      action={
        canWrite ? (
          <ButtonLink
            href={`${SERVICE_ROUTES.packagesNew}?service=${category}`}
            label={fill(text.addFor, { category: name })}
          >
            {text.add}
          </ButtonLink>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <p className={styles.note}>
          {category === "personal_training" ? text.ptEmpty : text.empty}
        </p>
      ) : (
        <ul className={styles.list}>
          {rows.map((row) => (
            <PackageItem key={row.id} row={row} text={text} />
          ))}
        </ul>
      )}
    </Card>
  );
}
