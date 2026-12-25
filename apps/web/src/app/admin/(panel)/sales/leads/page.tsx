import type { LeadRequestRow } from "@masar/db";
import { hasPermission, TRIAL_GOALS, TRIAL_SLOTS } from "@masar/domain";
import type { Metadata } from "next";
import { RevealPhone, type RevealPhoneLabels } from "@/components/admin/sales/reveal-phone";
import { Cell, DataTable, TableCard } from "@/components/admin/ui/data-table";
import {
  ButtonLink,
  EmptyState,
  Ltr,
  PageHeader,
  Tabs,
  buttonClass,
} from "@/components/admin/ui/kit";
import { ToolbarSearch, toolbarStyles } from "@/components/admin/ui/toolbar";
import { TRIAL_GOAL_LABELS, TRIAL_SLOT_LABELS } from "@/components/trial/trial-options";
import { ADMIN_ROUTES, FALLBACK_TIMEZONE } from "@/config/admin";
import { LEADS_LIST_LIMIT } from "@/config/leads";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { staffClub } from "@/server/admin/club";
import { requireStaff } from "@/server/admin/guard";
import { getSiteContent } from "@/server/content/site-content";
import {
  leadsHref,
  listLeadsForStaff,
  parseLeadsQuery,
  type LeadsFilter,
} from "@/server/admin/sales/leads";

type LeadsText = AdminDictionary["sales"]["leads"];

const CODE_MAX_LENGTH = 16;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.leads.title };
}

function labelOf<K extends string>(
  keys: readonly K[],
  labels: Readonly<Record<K, string>>,
  stored: string | null,
  fallback: string,
): string {
  const key = keys.find((candidate) => candidate === stored);
  return key === undefined ? fallback : labels[key];
}

type Interests = Readonly<Record<string, string>>;

/** ما اختاره أو كتبه الزائر، بنصوص النموذج العربية للمفاتيح المحفوظة. */
function detailOf(row: LeadRequestRow, text: LeadsText, interests: Interests): string {
  if (row.kind === "trial") {
    const goal = labelOf(TRIAL_GOALS, TRIAL_GOAL_LABELS.ar, row.trialGoal, text.unknownChoice);
    const slot = labelOf(TRIAL_SLOTS, TRIAL_SLOT_LABELS.ar, row.trialSlot, text.unknownChoice);
    return `${row.trialCode ?? ""} · ${goal} · ${slot}`;
  }
  const key = row.interest ?? "";
  const interest = Object.hasOwn(interests, key) ? (interests[key] ?? "") : text.unknownChoice;
  return row.message === null ? interest : `${interest} · ${row.message}`;
}

function LeadsTable({
  rows,
  text,
  timeZone,
  interests,
  reveal,
}: {
  readonly rows: readonly LeadRequestRow[];
  readonly text: LeadsText;
  readonly timeZone: string;
  /** نصوص الاهتمامات المنشورة بالعربية، كما يراها الزائر. */
  readonly interests: Interests;
  /** نصوص زر الكشف لمن يملك `customers.reveal_phone`، وإلا null: الرقم يبقى مقنَّعًا. */
  readonly reveal: RevealPhoneLabels | null;
}) {
  const { columns } = text;
  return (
    <DataTable caption={text.caption} columns={Object.values(columns)} testId="leads-table">
      {rows.map((row) => (
        <tr key={row.id}>
          <Cell label={columns.createdAt} nowrap muted>
            {formatDateTime(row.createdAt, timeZone)}
          </Cell>
          <Cell label={columns.kind}>{text.kinds[row.kind]}</Cell>
          <Cell label={columns.name} strong>
            <bdi>{row.name}</bdi>
          </Cell>
          <Cell label={columns.mobile} nowrap>
            {row.mobile === null ? text.noMobile : <Ltr>{row.mobile}</Ltr>}
            {row.mobile === null || reveal === null ? null : (
              <RevealPhone source="lead" id={row.id} labels={reveal} subject={row.name} />
            )}
          </Cell>
          <Cell label={columns.detail}>
            <bdi>{detailOf(row, text, interests)}</bdi>
          </Cell>
          <Cell label={columns.repeats} align="numeric">
            {formatNumber(row.sameMobileCount)}
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}

function CodeSearch({ filter, text }: { readonly filter: LeadsFilter; readonly text: LeadsText }) {
  return (
    <form
      method="get"
      action={ADMIN_ROUTES.leads}
      className={toolbarStyles.form}
      aria-label={text.search.legend}
    >
      <ToolbarSearch
        id="leads-code"
        name="code"
        label={text.search.code}
        defaultValue={filter.code ?? ""}
        placeholder={text.search.codePlaceholder}
        dir="ltr"
        autoComplete="off"
        maxLength={CODE_MAX_LENGTH}
        data-admin-search=""
      />
      <div className={toolbarStyles.actions}>
        {filter.code === null ? null : (
          <ButtonLink href={ADMIN_ROUTES.leads} variant="ghost" size="small">
            {text.search.clear}
          </ButtonLink>
        )}
        <button type="submit" className={buttonClass({ size: "small" })}>
          {text.search.submit}
        </button>
      </div>
    </form>
  );
}

function LeadsEmpty({ filter, text }: { readonly filter: LeadsFilter; readonly text: LeadsText }) {
  if (filter.code === null) {
    return <EmptyState icon="customers" title={text.empty.title} description={text.empty.lead} />;
  }
  const title = filter.trialCode === null ? text.empty.invalidCodeTitle : text.empty.codeTitle;
  return <EmptyState icon="customers" title={title} description={text.empty.codeLead} />;
}

interface Props {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}

/** طلبات الزوار (`/admin/sales/leads`): قائمة قراءة فقط لنادي الموظف، وبحث الاستقبال برمز التذكرة. */
export default async function LeadsPage({ searchParams }: Props) {
  const context = await requireStaff("customers.read");
  const { sales, errors } = getAdminDictionary();
  const text = sales.leads;
  // الملاحظة الطويلة تحت الزر مكانها وصف الصفحة: الصف يحمل الزر وحده
  const reveal = hasPermission(context.staff.role, "customers.reveal_phone")
    ? { ...sales.customers.reveal, lead: "", errors }
    : null;
  const filter = parseLeadsQuery(await searchParams);
  const [rows, club, site] = await Promise.all([
    listLeadsForStaff(context, filter, new Date()),
    staffClub(context.staff.clubId),
    getSiteContent("ar"),
  ]);
  const tabs = ([null, "trial", "contact"] as const).map((kind) => ({
    id: kind ?? "all",
    label: text.tabs[kind ?? "all"],
    href: leadsHref(ADMIN_ROUTES.leads, kind),
  }));
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <Tabs label={text.tabs.label} current={filter.kind ?? "all"} tabs={tabs} />
      <TableCard
        toolbar={<CodeSearch filter={filter} text={text} />}
        footer={fill(text.limitNote, { limit: formatNumber(LEADS_LIST_LIMIT) })}
      >
        {rows.length === 0 ? (
          <LeadsEmpty filter={filter} text={text} />
        ) : (
          <LeadsTable
            rows={rows}
            text={text}
            timeZone={club?.timezone ?? FALLBACK_TIMEZONE}
            interests={site.dictionary.contact.interests}
            reveal={reveal}
          />
        )}
      </TableCard>
    </>
  );
}
