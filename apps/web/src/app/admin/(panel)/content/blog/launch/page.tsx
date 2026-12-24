import type { Metadata } from "next";
import { AdminForm } from "@/components/admin/admin-form";
import { CheckboxField } from "@/components/admin/ui/fields";
import { Alert, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection, SettingsStack } from "@/components/admin/ui/section";
import { getAdminDictionary } from "@/i18n/admin";
import { publishLaunchAction } from "@/server/admin/actions/blog-status";
import { launchCandidates } from "@/server/admin/blog/launch";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.launch.title };
}

/** نشر دفعة الإطلاق بلا مراجعة (القرار 152): للمالك وحده، والمحدد فقط، بإقرار صريح. */
export default async function BlogLaunchPage(props: PageProps<"/admin/content/blog/launch">) {
  const { staff } = await requireStaff("blog.publish_unreviewed");
  const dictionary = getAdminDictionary();
  const text = dictionary.blog.launch;
  const [query, articles] = await Promise.all([props.searchParams, launchCandidates(staff.clubId)]);
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <Notice text={noticeText(query.done, dictionary)} />
      {articles.length === 0 ? (
        <p>{text.empty}</p>
      ) : (
        <>
          <Alert tone="warning">{text.warning}</Alert>
          <AdminForm
            action={publishLaunchAction}
            labels={{ submit: text.submit, errors: dictionary.errors }}
          >
            <SettingsStack>
              <SettingsSection title={text.listTitle} description={text.listLead}>
                {articles.map(({ record, title }) => (
                  <CheckboxField
                    key={record.id}
                    id={`launch-${record.id}`}
                    name="article"
                    value={record.id}
                    defaultChecked
                    label={`${title} — ${dictionary.blog.topics[record.topic]}`}
                  />
                ))}
                <CheckboxField
                  id="launch-confirm"
                  name="confirm"
                  value="yes"
                  label={text.confirm}
                />
              </SettingsSection>
            </SettingsStack>
          </AdminForm>
        </>
      )}
    </>
  );
}
