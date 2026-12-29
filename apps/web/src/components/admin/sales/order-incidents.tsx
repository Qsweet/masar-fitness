import type { OrderDetail, OrderIncidentView } from "@masar/db";
import {
  hasPermission,
  incidentClosingProblem,
  parseIncidentResolution,
  type StaffRole,
} from "@masar/domain";
import { orderIncidentPath } from "@/config/admin";
import { lookup, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatDateTime } from "@/i18n/admin/format";
import { closableIncident } from "@/server/admin/sales/order-view";
import { Cell, DataTable } from "../ui/data-table";
import { Badge, ButtonLink, Card } from "../ui/kit";

const STAFF_PREFIX = "staff:";

interface IncidentsProps {
  readonly detail: OrderDetail;
  readonly dictionary: AdminDictionary;
  readonly names: ReadonlyMap<string, string>;
  /** زر الإغلاق لمن يملك `orders.settle` وحده، والصفحة والإجراء يعيدان الفحص. */
  readonly role: StaffRole;
}

type ResultProps = Pick<IncidentsProps, "dictionary" | "names"> & {
  readonly incident: OrderIncidentView;
};

/** نتيجة المغلقة وملاحظتها ومن أغلقها؛ نص لم تكتبه اللوحة يُعرض كما هو. */
function IncidentResult({ incident, dictionary, names }: ResultProps) {
  const { resolution, resolvedBy } = incident;
  if (resolution === null) {
    return "—";
  }
  const text = dictionary.sales.orders.incident;
  const parsed = parseIncidentResolution(resolution);
  const name =
    names.get((resolvedBy ?? "").replace(STAFF_PREFIX, "")) ?? dictionary.audit.unknownStaff;
  return (
    <>
      <strong>{parsed === undefined ? resolution : text.outcomes[parsed.outcome]}</strong>
      <br />
      {parsed === undefined ? null : (
        <>
          {parsed.note}
          <br />
        </>
      )}
      {fill(text.by, { name })}
    </>
  );
}

/** حوادث الدفع ونتائجها، وزر إغلاق المفتوحة، أو سبب انتظارها (ENG-078). */
export function OrderIncidents({ detail, dictionary, names, role }: IncidentsProps) {
  if (detail.incidents.length === 0) {
    return null;
  }
  const { sales } = dictionary;
  const text = sales.orders.detail;
  const canResolve = hasPermission(role, "orders.settle");
  const columns = text.incidentColumns;
  const when = (date: Date) => formatDateTime(date, detail.order.timeZone);
  const closable = (id: string) => canResolve && closableIncident(detail, id) !== undefined;
  const waitsForOrder = ({ kind, resolvedAt }: OrderIncidentView) =>
    canResolve &&
    resolvedAt === null &&
    incidentClosingProblem(kind, detail.order.status) === "incident.order_not_settled";
  return (
    <Card title={text.incidents} flush>
      <DataTable
        caption={text.incidents}
        columns={Object.values(columns)}
        testId="order-incidents"
        actionsLabel={sales.orders.incident.actions}
      >
        {detail.incidents.map((incident) => (
          <tr key={incident.id}>
            <Cell label={columns.kind} strong>
              {lookup(sales.statuses.incident, incident.kind, incident.kind)}
            </Cell>
            <Cell label={columns.opened} muted nowrap>
              {when(incident.openedAt)}
            </Cell>
            <Cell label={columns.resolved}>
              {incident.resolvedAt === null ? (
                <Badge tone="warning">{text.incidentOpen}</Badge>
              ) : (
                when(incident.resolvedAt)
              )}
            </Cell>
            <Cell label={columns.result}>
              <IncidentResult incident={incident} dictionary={dictionary} names={names} />
            </Cell>
            <Cell label="">
              {closable(incident.id) ? (
                <ButtonLink
                  href={`${orderIncidentPath(detail.order.id)}?incident=${incident.id}`}
                  size="small"
                >
                  {sales.orders.incident.open}
                </ButtonLink>
              ) : null}
              {waitsForOrder(incident) ? sales.orders.incident.waitsForOrder : null}
            </Cell>
          </tr>
        ))}
      </DataTable>
    </Card>
  );
}
