import "server-only";
import {
  articlesApprovedBy,
  createPerson,
  findPerson,
  listStaff,
  updatePerson,
  type PersonRecord,
} from "@masar/db";
import {
  err,
  isValidReviewer,
  ok,
  validatePerson,
  type PersonInput,
  type Result,
} from "@masar/domain";
import { getDb } from "../../db";
import { failureOf, readFormValues, type FormFailure, type FormValues } from "../field-form";
import { isUuid } from "../form";
import type { StaffContext } from "../session";
import { CHECKED, PERSON_FIELDS } from "./people-names";

/**
 * نموذج الشخص (القرار 123) للمالك والمدير: الهوية باللغتين، والصورة، والدور، والحساب المربوط، والظهور
 * والموافقة. حقول الأخطاء بأسماء المجال (`name.ar`…) تُحوَّل إلى أسماء الحقول هنا.
 */
export { CHECKED, PERSON_FIELDS } from "./people-names";
const RAW = { short: 400, bio: 2_400 };

/** حقل المجال ← حقل النموذج (`name.ar` ← `nameAr`). */
const DOMAIN_TO_FORM: Readonly<Record<string, string>> = {
  "name.ar": PERSON_FIELDS.nameAr,
  "name.en": PERSON_FIELDS.nameEn,
  "role.ar": PERSON_FIELDS.roleAr,
  "role.en": PERSON_FIELDS.roleEn,
  "credentials.ar": PERSON_FIELDS.credentialsAr,
  "credentials.en": PERSON_FIELDS.credentialsEn,
  "bio.ar": PERSON_FIELDS.bioAr,
  "bio.en": PERSON_FIELDS.bioEn,
  photoAssetId: PERSON_FIELDS.photoId,
};

export function readPersonValues(formData: FormData): FormValues {
  const limits = Object.values(PERSON_FIELDS).map((name): [string, number] => [
    name,
    name === PERSON_FIELDS.bioAr || name === PERSON_FIELDS.bioEn ? RAW.bio : RAW.short,
  ]);
  return readFormValues(formData, Object.fromEntries(limits));
}

const flag = (value: boolean) => (value ? CHECKED : "");

/** شخص جديد: مراجع، مخفي، بلا موافقة، حتى يُكتب ما أرسله المالك. */
const NEW_PERSON: FormValues = {
  [PERSON_FIELDS.canReview]: CHECKED,
};

export function personValues(person: PersonRecord | null): FormValues {
  if (person === null) {
    return NEW_PERSON;
  }
  const F = PERSON_FIELDS;
  return {
    [F.id]: person.id,
    [F.lockToken]: person.lockToken,
    [F.slug]: person.slug,
    [F.nameAr]: person.name.ar,
    [F.nameEn]: person.name.en,
    [F.roleAr]: person.role.ar,
    [F.roleEn]: person.role.en,
    [F.credentialsAr]: person.credentials.ar,
    [F.credentialsEn]: person.credentials.en,
    [F.bioAr]: person.bio.ar,
    [F.bioEn]: person.bio.en,
    [F.photoId]: person.photoAssetId ?? "",
    [F.staffUserId]: person.staffUserId ?? "",
    [F.canAuthor]: flag(person.canAuthor),
    [F.canReview]: flag(person.canReview),
    [F.active]: flag(person.active),
    [F.consent]: flag(person.consent),
  };
}

function personInput(values: FormValues): PersonInput {
  const F = PERSON_FIELDS;
  const pair = (ar: string, en: string) => ({ ar: values[ar] ?? "", en: values[en] ?? "" });
  const id = (name: string) => (isUuid(values[name] ?? "") ? (values[name] ?? null) : null);
  return {
    slug: values[F.slug] ?? "",
    name: pair(F.nameAr, F.nameEn),
    role: pair(F.roleAr, F.roleEn),
    credentials: pair(F.credentialsAr, F.credentialsEn),
    bio: pair(F.bioAr, F.bioEn),
    photoAssetId: id(F.photoId),
    staffUserId: id(F.staffUserId),
    canAuthor: values[F.canAuthor] === CHECKED,
    canReview: values[F.canReview] === CHECKED,
    active: values[F.active] === CHECKED,
    consent: values[F.consent] === CHECKED,
  };
}

export interface SavedPerson {
  readonly id: string;
  readonly created: boolean;
  /** مقالات منشورة اختفت لأن مراجعها لم يعد صالحًا (سُحبت موافقته أو عُطِّل): يُشعَر IndexNow بها */
  readonly hidden: readonly { readonly slug: string; readonly locales: readonly string[] }[];
}

export async function savePerson(
  context: StaffContext,
  values: FormValues,
  now: Date,
): Promise<Result<SavedPerson, FormFailure>> {
  const validated = validatePerson(personInput(values));
  if (!validated.ok) {
    return err(
      failureOf(
        validated.error.map((issue) => ({
          ...issue,
          field: DOMAIN_TO_FORM[issue.field] ?? issue.field,
        })),
      ),
    );
  }
  const write = {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    person: validated.value,
    now,
  };
  const id = values[PERSON_FIELDS.id] ?? "";
  if (id === "") {
    const created = await createPerson(getDb(), write);
    return created.ok
      ? ok({ id: created.value, created: true, hidden: [] })
      : err(failureOf(created.error));
  }
  const lockToken = values[PERSON_FIELDS.lockToken] ?? "";
  const before = await findPerson(getDb(), context.staff.clubId, id);
  const saved = await updatePerson(getDb(), { ...write, id, lockToken });
  if (!saved.ok) {
    return err(failureOf(saved.error));
  }
  const lost = before !== null && isValidReviewer(before) && !isValidReviewer(validated.value);
  return ok({
    id,
    created: false,
    hidden: lost ? await articlesApprovedBy(getDb(), context.staff.clubId, id) : [],
  });
}

/** حسابات النادي النشطة لربط المراجع بحسابه، بلا حساب الموظف نفسه (لا يربط أحد شخصًا بحسابه). */
export async function staffOptions(clubId: string, selfId: string) {
  const staff = await listStaff(getDb(), clubId);
  return staff
    .filter((member) => member.status === "active" && member.id !== selfId)
    .map((member) => ({ value: member.id, label: member.displayName }));
}
