import type { ComplaintStatus } from "@masar/domain";
import type { Dictionary } from "@/i18n/dictionaries";

/** حالتا النموذجين بين الخادم والمتصفح (القرار 185): قيم كما كُتبت، ورموز أخطاء يترجمها قاموس الصفحة. */
export type ComplaintError = keyof Dictionary["complaints"]["errors"];

export const COMPLAINT_FIELDS = [
  "category",
  "description",
  "name",
  "mobile",
  "email",
  "relatedNumber",
] as const;
export type ComplaintField = (typeof COMPLAINT_FIELDS)[number];
export type ComplaintValues = Readonly<Record<ComplaintField, string>>;

export interface ComplaintFormState {
  readonly values: ComplaintValues;
  readonly errors: Readonly<Partial<Record<ComplaintField | "form", ComplaintError>>>;
  /** رقم الطلب المحفوظ؛ null ما لم يُحفظ شيء. */
  readonly reference: string | null;
}

export const EMPTY_COMPLAINT_VALUES: ComplaintValues = {
  category: "",
  description: "",
  name: "",
  mobile: "",
  email: "",
  relatedNumber: "",
};

export const TRACK_FIELDS = ["reference", "mobile"] as const;
export type TrackField = (typeof TRACK_FIELDS)[number];

export interface ComplaintProgressView {
  readonly status: ComplaintStatus;
  /** يومان بتقويم النادي (‎YYYY-MM-DD‎)، بلا وقت. */
  readonly sentOn: string;
  readonly updatedOn: string;
}

export interface TrackFormState {
  readonly values: Readonly<Record<TrackField, string>>;
  readonly errors: Readonly<Partial<Record<TrackField | "form", ComplaintError>>>;
  readonly progress: ComplaintProgressView | null;
}

export const EMPTY_TRACK_STATE: TrackFormState = {
  values: { reference: "", mobile: "" },
  errors: {},
  progress: null,
};
