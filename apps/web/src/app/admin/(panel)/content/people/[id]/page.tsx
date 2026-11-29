import { findPerson } from "@masar/db";
import { isPublicPerson } from "@masar/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PersonForm } from "@/components/admin/blog/person-form";
import { Badge, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { savePersonAction } from "@/server/admin/actions/blog-people";
import { personValues, staffOptions } from "@/server/admin/blog/people-form";
import { clubTimezone } from "@/server/admin/content/timezone";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { assetOptions } from "@/server/admin/slider/slider-view";
import { getDb } from "@/server/db";

/** عنوان ثابت: لا يُقرأ معرّف من الرابط قبل الحارس. */
export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.people.title };
}

/** شخص واحد: هويته وصورته ودوره وحسابه وظهوره، وموافقته بتاريخها (القرار 123). */
export default async function PersonPage(props: PageProps<"/admin/content/people/[id]">) {
  const { staff } = await requireStaff("blog.people");
  const { id } = await props.params;
  const person = isUuid(id) ? await findPerson(getDb(), staff.clubId, id) : null;
  if (person === null) {
    notFound();
  }
  const dictionary = getAdminDictionary();
  const text = dictionary.blog.people;
  const [assets, members, timezone] = await Promise.all([
    assetOptions(staff.clubId),
    staffOptions(staff.clubId, staff.id),
    clubTimezone(staff.clubId),
  ]);
  const visible = isPublicPerson(person);
  const consentNote =
    person.consentRecordedAt === null
      ? null
      : fill(text.form.consentRecorded, {
          date: formatDateTime(person.consentRecordedAt, timezone),
        });
  return (
    <>
      <PageHeader
        title={person.name.ar}
        description={person.role.ar}
        badge={
          <Badge tone={visible ? "success" : "neutral"}>
            {visible ? text.states.public : text.states.hidden}
          </Badge>
        }
        back={{ href: ADMIN_ROUTES.blogPeople, label: text.title }}
      />
      <Notice text={noticeText((await props.searchParams).done, dictionary)} />
      <PersonForm
        key={person.lockToken}
        action={savePersonAction}
        values={personValues(person)}
        assets={assets}
        staff={members}
        consentNote={consentNote}
        dictionary={dictionary}
      />
    </>
  );
}
