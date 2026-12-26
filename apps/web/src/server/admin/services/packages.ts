import "server-only";
import {
  createServicePackage,
  setProductStatus,
  staffActor,
  updateServicePackage,
  type ServicePackageRow,
} from "@masar/db";
import {
  err,
  hasPermission,
  ok,
  validateServicePackage,
  type DomainError,
  type ProductStatusAction,
  type Result,
  type ServicePackageDraft,
} from "@masar/domain";
import { getDb } from "../../db";
import { failureOf, type FormFailure, type FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { packageInput } from "./package-form";

/** كتابات باقات الخدمات باسم الموظف وداخل ناديه (القرار 179). القواعد في المجال، والأقفال والتدقيق في القاعدة. */
const SLUG_ID_LENGTH = 8;

/** معرّف داخلي ثابت من الخدمة ومعرّف المنتج: لا يُسأل عنه المالك، والإرسال الثاني ينتهي بالمعرّف نفسه. */
export function packageSlug(category: string, productId: string): string {
  return `${category.replaceAll("_", "-")}-${productId.replaceAll("-", "").slice(-SLUG_ID_LENGTH)}`;
}

export function readPackageDraft(values: FormValues): Result<ServicePackageDraft, FormFailure> {
  const draft = validateServicePackage(packageInput(values));
  return draft.ok ? draft : err(failureOf(draft.error));
}

export async function createPackage(
  { staff }: StaffContext,
  productId: string,
  values: FormValues,
): Promise<Result<string, FormFailure>> {
  const draft = readPackageDraft(values);
  if (!draft.ok) {
    return draft;
  }
  const created = await createServicePackage(getDb(), {
    productId,
    clubId: staff.clubId,
    slug: packageSlug(draft.value.terms.category, productId),
    draft: draft.value,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  return created.ok ? ok(created.value.productId) : err(failureOf(created.error));
}

export async function savePackage(
  { staff }: StaffContext,
  target: { readonly productId: string; readonly lockToken: string },
  draft: ServicePackageDraft,
): Promise<Result<true, FormFailure>> {
  const saved = await updateServicePackage(getDb(), {
    ...target,
    clubId: staff.clubId,
    draft,
    canChangePublished: hasPermission(staff.role, "catalog.publish"),
    actor: staffActor(staff.id),
    now: new Date(),
  });
  return saved.ok ? ok(true) : err(failureOf(saved.error));
}

export async function changePackageStatus(
  { staff }: StaffContext,
  target: {
    readonly productId: string;
    readonly lockToken: string;
    readonly action: ProductStatusAction;
  },
): Promise<Result<ServicePackageRow["status"], DomainError>> {
  const changed = await setProductStatus(getDb(), {
    ...target,
    clubId: staff.clubId,
    confirmLast: false,
    kind: "service",
    actor: staffActor(staff.id),
    now: new Date(),
  });
  return changed.ok ? ok(changed.value.status) : changed;
}
