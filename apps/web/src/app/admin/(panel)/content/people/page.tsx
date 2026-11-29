import { listPeople } from "@masar/db";
import type { Metadata } from "next";
import { PeopleTable } from "@/components/admin/blog/people-table";
import { TableCard } from "@/components/admin/ui/data-table";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.people.title };
}

/** المؤلفون والمراجعون الحقيقيون (القرار 123)، للمالك والمدير (`blog.people`). */
export default async function PeoplePage() {
  const { staff } = await requireStaff("blog.people");
  const text = getAdminDictionary().blog.people;
  const people = await listPeople(getDb(), staff.clubId);
  const add = (
    <ButtonLink href={ADMIN_ROUTES.blogPeopleNew} variant="primary">
      {text.add}
    </ButtonLink>
  );
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        {add}
      </PageHeader>
      <TableCard>
        {people.length === 0 ? (
          <EmptyState icon="staff" title={text.empty.title} description={text.empty.lead}>
            {add}
          </EmptyState>
        ) : (
          <PeopleTable people={people} labels={text} />
        )}
      </TableCard>
    </>
  );
}
