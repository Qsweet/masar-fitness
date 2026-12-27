import type { AdminDictionary } from "@/i18n/admin";
import { COMPLAINT_ADMIN_ROUTES } from "@/config/admin-complaints";
import { COMPLAINT_LIMITS_TEXT } from "@/config/complaints";
import { cx } from "@/lib/cx";
import { isFiltered, OVERDUE_ONLY, type ComplaintsFilter } from "@/server/admin/complaints/query";
import { ButtonLink, buttonClass } from "../ui/kit";
import { ToolbarField, ToolbarSearch, toolbarStyles } from "../ui/toolbar";

type Text = AdminDictionary["complaints"];

interface FilterSelectProps {
  readonly name: string;
  readonly label: string;
  readonly all: string;
  readonly value: string | undefined;
  readonly options: Readonly<Record<string, string>>;
}

function FilterSelect({ name, label, all, value, options }: FilterSelectProps) {
  const id = `complaints-${name}`;
  return (
    <ToolbarField id={id} label={label}>
      <select id={id} name={name} defaultValue={value ?? ""} className={toolbarStyles.control}>
        <option value="">{all}</option>
        {Object.entries(options).map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </select>
    </ToolbarField>
  );
}

function Selects({ filter, text }: { readonly filter: ComplaintsFilter; readonly text: Text }) {
  const { filters } = text;
  const { all } = filters;
  const overdue = { [OVERDUE_ONLY]: filters.overdueOnly };
  return (
    <>
      <FilterSelect
        name="status"
        label={filters.status}
        all={all}
        value={filter.status}
        options={text.statuses}
      />
      <FilterSelect
        name="category"
        label={filters.category}
        all={all}
        value={filter.category}
        options={text.categories}
      />
      <FilterSelect
        name="department"
        label={filters.department}
        all={all}
        value={filter.department}
        options={text.departments}
      />
      <FilterSelect
        name="priority"
        label={filters.priority}
        all={all}
        value={filter.priority}
        options={text.priorities}
      />
      <FilterSelect
        name="overdue"
        label={filters.overdue}
        all={all}
        value={filter.overdue ? OVERDUE_ONLY : undefined}
        options={overdue}
      />
    </>
  );
}

/** نموذج GET عادي: التصفية في الرابط، ويعمل بلا JavaScript. */
export function ComplaintFilters(props: {
  readonly filter: ComplaintsFilter;
  readonly text: Text;
}) {
  const { filter, text } = props;
  const { filters } = text;
  return (
    <form
      method="get"
      action={COMPLAINT_ADMIN_ROUTES.list}
      className={toolbarStyles.form}
      aria-label={filters.legend}
    >
      <ToolbarSearch
        id="complaints-ref"
        name="ref"
        label={filters.reference}
        placeholder={filters.reference}
        defaultValue={filter.typed}
        dir="ltr"
        autoComplete="off"
        maxLength={COMPLAINT_LIMITS_TEXT.reference}
        data-admin-search=""
      />
      <Selects {...props} />
      <div className={cx(toolbarStyles.actions, toolbarStyles.end)}>
        {isFiltered(filter) ? (
          <ButtonLink href={COMPLAINT_ADMIN_ROUTES.list} variant="ghost" size="small">
            {filters.clear}
          </ButtonLink>
        ) : null}
        <button type="submit" className={buttonClass({ size: "small" })}>
          {filters.apply}
        </button>
      </div>
    </form>
  );
}
