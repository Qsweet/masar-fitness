import "server-only";
import {
  COMPLAINT_CATEGORIES,
  ok,
  parseComplaintReference,
  parseSaudiMobile,
  sanitizeFreeText,
  type ComplaintCategory,
  type SaudiMobile,
} from "@masar/domain";
import { COMPLAINT_LIMITS_TEXT as MAX } from "@/config/complaints";
import { visibleName } from "@/lib/visible-name";
import { parseCustomerEmail } from "../checkout/email";
import type {
  ComplaintField,
  ComplaintFormState,
  ComplaintValues,
  TrackField,
  TrackFormState,
} from "./form-state";

const LINE_BREAK = /\r\n?/g;
/** ما يُعاد إلى الحقل بعد خطأ: يتسع للخطأ نفسه ولا يعيد نصًا بلا حد. */
const ECHO_FACTOR = 2;

function text(formData: FormData, name: string, max: number): string {
  const value = formData.get(name);
  return typeof value === "string"
    ? value.replace(LINE_BREAK, "\n").slice(0, max * ECHO_FACTOR)
    : "";
}

export function readComplaintValues(formData: FormData): ComplaintValues {
  const value = (field: ComplaintField) =>
    text(formData, field, field === "category" ? MAX.name : MAX[field]);
  return {
    category: value("category"),
    description: value("description"),
    name: value("name"),
    mobile: value("mobile"),
    email: value("email"),
    relatedNumber: value("relatedNumber"),
  };
}

export interface ComplaintDraft {
  readonly category: ComplaintCategory;
  readonly description: string;
  readonly name: string;
  readonly mobile: SaudiMobile;
  readonly email: string | null;
  readonly relatedNumber: string | null;
}

type Errors = ComplaintFormState["errors"];
export type ParsedComplaint =
  | { readonly ok: true; readonly value: ComplaintDraft }
  | { readonly ok: false; readonly errors: Errors };

function descriptionError(description: string): Errors {
  if (visibleName(description) === "") {
    return { description: "description_required" };
  }
  return description.length > MAX.description ? { description: "description_long" } : {};
}

/** النص يُنظَّف من محارف التحكم وعلامات الاتجاه ولا يُرفض بسببها. */
function read(values: ComplaintValues) {
  const related = visibleName(values.relatedNumber);
  return {
    category: COMPLAINT_CATEGORIES.find((code) => code === values.category),
    description: sanitizeFreeText(values.description),
    name: visibleName(values.name),
    mobile: parseSaudiMobile(values.mobile),
    email: values.email.trim() === "" ? ok(null) : parseCustomerEmail(values.email),
    relatedNumber: related === "" ? null : related,
  };
}

function errorsOf({ name, email, mobile, ...typed }: ReturnType<typeof read>): Errors {
  const badName = name === "" || name.length > MAX.name;
  const longNumber = (typed.relatedNumber?.length ?? 0) > MAX.relatedNumber;
  return {
    ...(typed.category === undefined ? { category: "category_required" } : {}),
    ...descriptionError(typed.description),
    ...(badName ? { name: "name_required" } : {}),
    ...(mobile.ok ? {} : { mobile: "mobile_invalid" }),
    ...(email.ok ? {} : { email: "email_invalid" }),
    ...(longNumber ? { relatedNumber: "related_long" } : {}),
  };
}

/** كل الأخطاء معًا، فيصلحها العميل مرة واحدة. */
export function parseComplaint(values: ComplaintValues): ParsedComplaint {
  const typed = read(values);
  const { category, mobile, email, description, name, relatedNumber } = typed;
  const errors = errorsOf(typed);
  if (category === undefined || !mobile.ok || !email.ok || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  const contact = { name, mobile: mobile.value, email: email.value };
  return { ok: true, value: { category, description, relatedNumber, ...contact } };
}

export function readTrackValues(formData: FormData): Readonly<Record<TrackField, string>> {
  return {
    reference: text(formData, "reference", MAX.reference),
    mobile: text(formData, "mobile", MAX.mobile),
  };
}

export type ParsedTrack =
  | { readonly ok: true; readonly reference: string; readonly mobile: SaudiMobile }
  | { readonly ok: false; readonly errors: TrackFormState["errors"] };

/** خطأ الشكل يُعرض بجانب حقله؛ لا يقول شيئًا عن وجود الطلب. */
export function parseTrack(values: Readonly<Record<TrackField, string>>): ParsedTrack {
  const reference = parseComplaintReference(values.reference);
  const mobile = parseSaudiMobile(values.mobile);
  if (reference !== null && mobile.ok) {
    return { ok: true, reference, mobile: mobile.value };
  }
  return {
    ok: false,
    errors: {
      ...(reference === null ? { reference: "reference_invalid" } : {}),
      ...(mobile.ok ? {} : { mobile: "mobile_invalid" }),
    },
  };
}
