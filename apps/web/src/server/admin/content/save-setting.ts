import "server-only";
import { DraftConflict, saveDraftEntries, staffActor } from "@masar/db";
import {
  fromForm,
  isSettingId,
  SETTING_LOCALE,
  settingKey,
  SETTINGS,
  type SettingId,
  type SettingIssue,
  type SettingObject,
} from "@masar/domain";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { getAdminDictionary, lookup } from "@/i18n/admin";
import { getDb } from "../../db";
import { knownSlidePaths } from "../../content/slider-links";
import type { FormFailure, FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { canEditSetting } from "./setting-view";

/**
 * حفظ إعداد منظَّم في المسودة (ADMIN_A3_CONTENT §5، §8.2): النموذج المسطّح يُبنى شجرةً ويمر بتحقق الشكل
 * وتدقيق النصوص والقواعد المترابطة، وأي رفض يعيد النموذج بخطأ كل حقل بجانبه ولا يُكتب شيء. القيمة
 * المساوية للافتراضي تُحفظ عودةً إليه لا تجاوزًا. حقائق النادي لمن يملك `content.facts` وحده.
 */
export interface SettingSubmission {
  readonly id: string;
  readonly values: FormValues;
  readonly lockToken: string;
  /** زر «عودة إلى الافتراضي». */
  readonly revert: boolean;
}

export type SettingOutcome =
  | { readonly ok: true; readonly id: SettingId }
  | { readonly ok: false; readonly failure: FormFailure };

function refused(reason: string): SettingOutcome {
  return { ok: false, failure: { error: reason, fields: {} } };
}

/** «الاسم («مقتطف»)» لما تفصيله `رمز|مقتطف`: قاعدة تدقيق أو رمز مرفوض. */
function namedDetail({ reason, detail = "" }: SettingIssue): string {
  const { content, settings } = getAdminDictionary();
  const names = { "content.copy_lint": content.lintRules, "settings.markup": settings.markupNames };
  if (reason !== "content.copy_lint" && reason !== "settings.markup") {
    return detail;
  }
  const [name = "", excerpt = ""] = detail.split("|");
  return `${lookup(names[reason], name, name)} («${excerpt}»)`;
}

export function fieldFailure(issues: readonly SettingIssue[]): FormFailure {
  const details = issues.flatMap((issue): [string, string][] => {
    if (issue.detail === undefined) {
      return [];
    }
    return [[issue.field, namedDetail(issue)]];
  });
  return {
    error: null,
    fields: Object.fromEntries(issues.map((issue) => [issue.field, issue.reason])),
    fieldDetails: Object.fromEntries(details),
  };
}

/** القيمة للحفظ: null حين تساوي الافتراضي (عودة إليه)، أو أخطاء الحقول. */
async function valueToSave(
  id: SettingId,
  submission: SettingSubmission,
): Promise<{ readonly value: SettingObject | null } | { readonly failure: FormFailure }> {
  if (submission.revert) {
    return { value: null };
  }
  const raw = fromForm(SETTINGS[id].shape, submission.values);
  const checked = SETTINGS[id].validate(raw, { knownPaths: await knownSlidePaths() });
  if (!checked.ok) {
    return { failure: fieldFailure(checked.error) };
  }
  const value: SettingObject = checked.value;
  const fallback: SettingObject = SITE_SETTING_DEFAULTS[id];
  return { value: JSON.stringify(value) === JSON.stringify(fallback) ? null : value };
}

export async function saveSetting(
  context: StaffContext,
  submission: SettingSubmission,
  now: Date,
): Promise<SettingOutcome> {
  const { staff } = context;
  const { id } = submission;
  if (!isSettingId(id)) {
    return refused("settings.unknown");
  }
  if (!canEditSetting(staff.role, id)) {
    return refused("settings.facts_only");
  }
  const prepared = await valueToSave(id, submission);
  if ("failure" in prepared) {
    return { ok: false, failure: prepared.failure };
  }
  const saved = await saveDraftEntries(getDb(), {
    clubId: staff.clubId,
    staffId: staff.id,
    actor: staffActor(staff.id),
    target: id,
    changes: [
      {
        key: settingKey(id),
        locale: SETTING_LOCALE,
        value: prepared.value,
        lockToken: submission.lockToken,
      },
    ],
    now,
  });
  if (saved.ok) {
    return { ok: true, id };
  }
  return refused(saved.error instanceof DraftConflict ? "content.stale_edit" : saved.error.reason);
}
