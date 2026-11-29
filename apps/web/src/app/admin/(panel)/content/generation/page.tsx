import { formatUsdCents, hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { GenerationSettingsForm } from "@/components/admin/blog/generation-parts";
import { GenerationRuns } from "@/components/admin/blog/generation-runs";
import { Alert, Badge, Notice, noticeText, PageHeader } from "@/components/admin/ui/kit";
import { SettingsSection, SettingsStack } from "@/components/admin/ui/section";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { saveGenerationAction } from "@/server/admin/actions/blog-people";
import { loadGenerationPage } from "@/server/admin/blog/generation-view";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.generation.title };
}

/**
 * «توليد المقالات» (القرار 125): الحالة (غير مفعّل بلا مفتاح على الخادم)، والسقف والوتيرة، والإنفاق هذا
 * الشهر، وسجل الدورات. خامل في هذه المرحلة: لا نداء لأي واجهة ذكاء اصطناعي.
 */
export default async function GenerationPage(props: PageProps<"/admin/content/generation">) {
  const { staff } = await requireStaff("blog.publish");
  const dictionary = getAdminDictionary();
  const text = dictionary.blog.generation;
  const page = await loadGenerationPage(staff.clubId, new Date());
  const { settings } = page;
  return (
    <>
      <PageHeader
        title={text.title}
        description={text.lead}
        badge={
          <Badge tone={page.state === "ready" ? "success" : "warning"}>
            {text.states[page.state]}
          </Badge>
        }
      />
      <Notice text={noticeText((await props.searchParams).done, dictionary)} />
      {page.state === "no_key" ? (
        <Alert tone="warning">
          <strong>{text.disabled}</strong> {text.disabledLead}
        </Alert>
      ) : null}
      <SettingsStack>
        <SettingsSection title={text.spendTitle}>
          <p data-testid="generation-spend">
            {fill(text.spendLine, {
              spent: formatUsdCents(page.spentCents),
              cap: formatUsdCents(settings.monthlyCapCents),
              remaining: formatUsdCents(page.remainingCents),
            })}
          </p>
        </SettingsSection>
        <SettingsSection title={text.capTitle} description={text.capLead}>
          {hasPermission(staff.role, "blog.pipeline") ? (
            <GenerationSettingsForm
              action={saveGenerationAction}
              values={{
                cap: String(settings.monthlyCapCents),
                cadence: String(settings.weeklyCadence),
              }}
              dictionary={dictionary}
            />
          ) : (
            <p>{text.readOnly}</p>
          )}
        </SettingsSection>
        <SettingsSection title={text.runsTitle} flush>
          <GenerationRuns runs={page.runs} timezone={page.timeZone} dictionary={dictionary} />
        </SettingsSection>
      </SettingsStack>
    </>
  );
}
