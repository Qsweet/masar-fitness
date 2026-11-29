import type { PersonRecord } from "@masar/db";
import { isPublicPerson } from "@masar/domain";
import { blogPersonPath } from "@/config/admin-blog";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { Cell, DataTable, RowLink } from "../ui/data-table";
import { Badge } from "../ui/kit";

type Labels = AdminDictionary["blog"]["people"];

function capacity(person: PersonRecord, labels: Labels): string {
  return [
    ...(person.canAuthor ? [labels.capacities.author] : []),
    ...(person.canReview ? [labels.capacities.reviewer] : []),
  ].join("، ");
}

/** الأشخاص (Table v2): الاسم رابط صفحته في اللوحة، والصفة، والدور، والظهور للعامة. */
export function PeopleTable({
  people,
  labels,
}: {
  readonly people: readonly PersonRecord[];
  readonly labels: Labels;
}) {
  const { columns } = labels;
  return (
    <DataTable
      caption={labels.title}
      columns={[columns.name, columns.role, columns.capacity, columns.state]}
      testId="people-table"
      compact
    >
      {people.map((person) => {
        const visible = isPublicPerson(person);
        return (
          <tr key={person.id}>
            <Cell label={columns.name} slot="title">
              <RowLink
                href={blogPersonPath(person.id)}
                label={fill(labels.open, { name: person.name.ar })}
              >
                {person.name.ar}
              </RowLink>
            </Cell>
            <Cell label={columns.role} slot="meta" muted>
              {person.role.ar}
            </Cell>
            <Cell label={columns.capacity} slot="value" muted>
              {capacity(person, labels)}
            </Cell>
            <Cell label={columns.state} slot="badge">
              <Badge tone={visible ? "success" : "neutral"}>
                {visible ? labels.states.public : labels.states.hidden}
              </Badge>
            </Cell>
          </tr>
        );
      })}
    </DataTable>
  );
}
