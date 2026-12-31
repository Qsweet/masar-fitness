import "server-only";
import {
  hasPermission,
  isSettingId,
  SETTING_IDS,
  settingKey,
  SETTINGS,
  toForm,
  type SettingId,
  type SettingObject,
  type Shape,
  type StaffRole,
} from "@masar/domain";
import { ABSENT_LOCK_TOKEN } from "@masar/db";
import {
  CONTRACT_ROUTES,
  INSTALLMENT_TERMS_ROUTE,
  LEGAL_ROUTES,
  PROGRAM_ROUTES,
  ROUTES,
  YALLA_LEGAL_ROUTES,
  YALLA_TRIAL_PATH,
} from "@/config/routes";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import type { SettingGroupId } from "@/i18n/admin/settings-ar";
import { textRegistry } from "../../content/registry";
import type { FormValues } from "../field-form";
import { loadContentState, type ContentState } from "./state";

/**
 * إعداد منظَّم كما تعرضه اللوحة (ADMIN_A3_CONTENT §9): قيمته الفعلية في المسودة (التجاوز، وإلا المنشور،
 * وإلا الافتراضي) مسطّحةً لحقول النموذج، وحالته، ورمز قفل صفه، وما فيه «بانتظار تأكيد المالك».
 */
export type SettingStatus = "default" | "draft" | "published";

export interface SettingView {
  readonly id: SettingId;
  readonly shape: Shape;
  readonly values: FormValues;
  readonly lockToken: string;
  readonly status: SettingStatus;
  /** في المسودة صف لهذا الإعداد (تجاوز أو عودة): زر «عودة إلى الافتراضي» يظهر. */
  readonly overridden: boolean;
  readonly pending: number;
  readonly canEdit: boolean;
}

/** إعدادات يلا ستارت: مجموعة مستقلة في اللوحة فلا تختلط بصفحتي النادي. */
const isYalla = (id: SettingId) => id.startsWith("legal.yalla") || id.startsWith("yalla.");

export const SETTING_GROUPS: Readonly<Record<SettingGroupId, readonly SettingId[]>> = {
  club: SETTING_IDS.filter((id) => id.startsWith("club.")),
  home: SETTING_IDS.filter((id) => id.startsWith("home.") || id.startsWith("site.")),
  pages: SETTING_IDS.filter((id) => /^(?:legal|page|program)\./.test(id) && !isYalla(id)),
  yalla: SETTING_IDS.filter(isYalla),
};

/** الصفحة العامة التي يظهر فيها الإعداد: وجهة «عاين المسودة» من نموذجه. */
const PREVIEW_PATHS: Readonly<Partial<Record<SettingId, string>>> = {
  "legal.terms": LEGAL_ROUTES.terms,
  "legal.returns": LEGAL_ROUTES.returns,
  "legal.contract": CONTRACT_ROUTES.club,
  "legal.installments": INSTALLMENT_TERMS_ROUTE,
  "legal.yallaTerms": YALLA_LEGAL_ROUTES.terms,
  "legal.yallaReturns": YALLA_LEGAL_ROUTES.returns,
  "legal.yallaContract": CONTRACT_ROUTES.yalla,
  "yalla.trial": YALLA_TRIAL_PATH,
  "page.location": ROUTES.location,
  "program.personalTraining": PROGRAM_ROUTES.personalTraining,
  "program.rehab": PROGRAM_ROUTES.rehab,
  "program.swimming": PROGRAM_ROUTES.swimming,
};

export function settingPreviewPath(id: SettingId): string {
  return PREVIEW_PATHS[id] ?? ROUTES.home;
}

export function canEditSetting(role: StaffRole, id: SettingId): boolean {
  return hasPermission(role, "content.write") && hasPermission(role, SETTINGS[id].permission);
}

/** عدد الحقول المعلَّمة «بانتظار تأكيد المالك»، والصفحة القانونية غير المراجَعة واحدة. */
function pendingCount(values: FormValues): number {
  const flagged = Object.entries(values).filter(
    ([field, value]) => field.endsWith("pending") && value !== "",
  ).length;
  const legalDraft = Object.hasOwn(values, "reviewed") && values.reviewed === "";
  return flagged + (legalDraft ? 1 : 0);
}

function json(value: SettingObject): string {
  return JSON.stringify(value);
}

export function settingView(state: ContentState, id: SettingId, role: StaffRole): SettingView {
  const draft = state.settings.settings.get(id);
  const published = state.published.settings.get(id);
  const fallback: SettingObject = SITE_SETTING_DEFAULTS[id];
  const row = state.rows.find((entry) => entry.key === settingKey(id));
  const shown = draft ?? fallback;
  const live = published ?? fallback;
  const values = toForm(SETTINGS[id].shape, shown);
  const status =
    json(shown) !== json(live) ? "draft" : published === undefined ? "default" : "published";
  return {
    id,
    shape: SETTINGS[id].shape,
    values,
    lockToken: row?.lockToken ?? ABSENT_LOCK_TOKEN,
    status,
    overridden: draft !== undefined,
    pending: pendingCount(values),
    canEdit: canEditSetting(role, id),
  };
}

export async function loadSettingView(
  clubId: string,
  id: string,
  role: StaffRole,
): Promise<SettingView | null> {
  if (!isSettingId(id)) {
    return null;
  }
  return settingView(await loadContentState(clubId, textRegistry()), id, role);
}

export async function loadSettingViews(clubId: string, role: StaffRole): Promise<SettingView[]> {
  const state = await loadContentState(clubId, textRegistry());
  return SETTING_IDS.map((id) => settingView(state, id, role));
}
