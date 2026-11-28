import { contentSettingPath } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import type { SettingGroupId } from "@/i18n/admin/settings-ar";
import { fill } from "@/i18n/fill";
import type { SettingView } from "@/server/admin/content/setting-view";
import { Cell, DataTable, RowLink } from "../ui/data-table";
import { SettingBadges } from "./setting-badges";
import styles from "./settings.module.css";

interface SettingsTableProps {
  readonly group: SettingGroupId;
  readonly views: readonly SettingView[];
  readonly text: AdminDictionary["settings"];
}

/** إعدادات مجموعة واحدة: الاسم وسطره، وحالته وما يحتاج مراجعة. الصف كله رابط إلى نموذجه. */
export function SettingsTable({ group, views, text }: SettingsTableProps) {
  const { columns } = text;
  return (
    <DataTable
      caption={text.groups[group]}
      columns={[columns.name, columns.status]}
      testId={`settings-${group}`}
      compact
    >
      {views.map((view) => {
        const item = text.items[view.id];
        return (
          <tr key={view.id}>
            <Cell label={columns.name} slot="title">
              <RowLink
                href={contentSettingPath(view.id)}
                label={fill(text.open, { name: item.title })}
              >
                {item.title}
              </RowLink>
              <span className={styles.rowLead}>{item.lead}</span>
            </Cell>
            <Cell label={columns.status} slot="badge">
              <SettingBadges view={view} text={text} />
            </Cell>
          </tr>
        );
      })}
    </DataTable>
  );
}
