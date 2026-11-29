import { sanitizeFreeText } from "../free-text";
import { IssueList, singleLine, type Validated } from "../field-input";
import { err, ok } from "../result";

/**
 * المؤلفون والمراجعون (القرار 123): أشخاص حقيقيون يرسل المالك أسماءهم ومؤهلاتهم وصورهم. لا يُخترع اسم
 * ولا مؤهل. الصفحة العامة والاسم في المقال لا يظهران إلا لشخص نشط وافق على النشر (`isPublicPerson`).
 */
export const PERSON_LIMITS = {
  slug: 60,
  name: 80,
  role: 80,
  credentials: 300,
  bio: 1_200,
} as const;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export interface PersonText {
  readonly ar: string;
  readonly en: string;
}

export interface PersonInput {
  readonly slug: string;
  readonly name: PersonText;
  readonly role: PersonText;
  readonly credentials: PersonText;
  readonly bio: PersonText;
  readonly photoAssetId: string | null;
  readonly canAuthor: boolean;
  readonly canReview: boolean;
  readonly active: boolean;
  readonly consent: boolean;
  /** حساب اللوحة الذي يوقّع به المراجع مراجعاته، أو null */
  readonly staffUserId: string | null;
}

type TextField = "name" | "role" | "credentials" | "bio";

function normalize(field: TextField, text: PersonText): PersonText {
  const clean = field === "bio" ? sanitizeFreeText : singleLine;
  return { ar: clean(text.ar), en: clean(text.en) };
}

function checkText(issues: IssueList, field: TextField, text: PersonText, required: boolean) {
  const limit = PERSON_LIMITS[field];
  if (required && text.ar === "") {
    issues.add(`${field}.ar`, "blog.person.required");
  }
  for (const locale of ["ar", "en"] as const) {
    if (text[locale].length > limit) {
      issues.add(`${field}.${locale}`, "blog.person.too_long");
    }
  }
}

/** تطبيع الشخص والتحقق منه: الاسم والصفة بالعربية إلزاميان، والشخص مؤلف أو مراجع على الأقل. */
export function validatePerson(input: PersonInput): Validated<PersonInput> {
  const issues = new IssueList();
  const value: PersonInput = {
    ...input,
    slug: singleLine(input.slug),
    name: normalize("name", input.name),
    role: normalize("role", input.role),
    credentials: normalize("credentials", input.credentials),
    bio: normalize("bio", input.bio),
  };
  if (!SLUG_PATTERN.test(value.slug) || value.slug.length > PERSON_LIMITS.slug) {
    issues.add("slug", "blog.person.slug_invalid");
  }
  checkText(issues, "name", value.name, true);
  checkText(issues, "role", value.role, true);
  checkText(issues, "credentials", value.credentials, false);
  checkText(issues, "bio", value.bio, false);
  // الإنجليزية كاملة أو غائبة: صفحة إنجليزية باسم بلا صفة لا تُنشر
  if ((value.name.en === "") !== (value.role.en === "")) {
    issues.add(value.name.en === "" ? "name.en" : "role.en", "blog.person.english_incomplete");
  }
  if (!value.canAuthor && !value.canReview) {
    issues.add("canReview", "blog.person.no_capacity");
  }
  return issues.empty ? ok(value) : err(issues.all);
}

/** يظهر للعامة (صفحته، واسمه على المقال) فقط إن كان نشطًا ووافق على النشر. */
export function isPublicPerson(person: { readonly active: boolean; readonly consent: boolean }) {
  return person.active && person.consent;
}

/** للشخص نسخة إنجليزية من صفحته حين كُتب اسمه وصفته بالإنجليزية. */
export function hasEnglishProfile(person: {
  readonly name: PersonText;
  readonly role: PersonText;
}) {
  return person.name.en !== "" && person.role.en !== "";
}
