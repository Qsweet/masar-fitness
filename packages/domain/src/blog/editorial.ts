import { IssueList, parseWholeNumber, singleLine, type Validated } from "../field-input";
import { err, ok } from "../result";
import { formatZonedDateTime } from "../zoned-time";
import { isBlogTopic, type BlogTopic } from "./topics";

/**
 * خط توليد المقالات (القرارات 130–137): قائمة الموضوعات التي يديرها المدير، والوتيرة (هل حان موعد
 * مسودة؟)، وأسباب توقف الدورة. منطق خالص بلا قاعدة ولا نموذج.
 */
export const TOPIC_INTENTS = ["informational", "decision", "local"] as const;
export type TopicIntent = (typeof TOPIC_INTENTS)[number];
export const TOPIC_LOCALES = ["ar", "en"] as const;
export type TopicLocale = (typeof TOPIC_LOCALES)[number];
export const TOPIC_STATUSES = ["queued", "drafted", "duplicate", "failed", "archived"] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

/** 1 أعلى أولوية و5 أدناها. */
export const MIN_TOPIC_PRIORITY = 1;
export const MAX_TOPIC_PRIORITY = 5;
export const TOPIC_TITLE_MAX = 160;
export const TOPIC_KEYWORD_MAX = 80;
/** فشلان للموضوع نفسه يخرجانه من الانتظار حتى يعيده المدير. */
export const MAX_TOPIC_ATTEMPTS = 2;

export interface TopicInput {
  readonly titleIdea: string;
  readonly intent: TopicIntent;
  readonly targetKeyword: string;
  readonly locale: TopicLocale;
  readonly blogTopic: BlogTopic;
  readonly priority: number;
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.some((item) => item === value);
}

export function isTopicStatus(value: unknown): value is TopicStatus {
  return isOneOf(TOPIC_STATUSES, value);
}

export function isTopicIntent(value: unknown): value is TopicIntent {
  return isOneOf(TOPIC_INTENTS, value);
}

export function isTopicLocale(value: unknown): value is TopicLocale {
  return isOneOf(TOPIC_LOCALES, value);
}

function checkedText(issues: IssueList, field: string, raw: string, max: number): string {
  const value = singleLine(raw);
  if (value === "") {
    issues.add(field, "editorial.topic.required");
  } else if (value.length > max) {
    issues.add(field, "editorial.topic.too_long");
  }
  return value;
}

/** قيمة من قائمة ثابتة، أو null مع خطأ الحقل. */
function choice<T>(issues: IssueList, field: string, value: string, valid: (v: unknown) => v is T) {
  if (valid(value)) {
    return value;
  }
  issues.add(field, "editorial.topic.required");
  return null;
}

function priorityOf(issues: IssueList, raw: string): number | null {
  const priority = parseWholeNumber(raw);
  if (priority === null || priority < MIN_TOPIC_PRIORITY || priority > MAX_TOPIC_PRIORITY) {
    issues.add("priority", "editorial.topic.priority_range");
    return null;
  }
  return priority;
}

function present<T>(value: T | null): value is T {
  return value !== null;
}

/** حقول موضوع جديد من نموذج اللوحة، مطبَّعة، أو كل أخطائها معًا. */
export function parseTopicInput(raw: Readonly<Record<string, string>>): Validated<TopicInput> {
  const issues = new IssueList();
  const field = (name: string) => raw[name] ?? "";
  const titleIdea = checkedText(issues, "titleIdea", field("titleIdea"), TOPIC_TITLE_MAX);
  const targetKeyword = checkedText(issues, "keyword", field("keyword"), TOPIC_KEYWORD_MAX);
  const intent = choice(issues, "intent", field("intent"), isTopicIntent);
  const locale = choice(issues, "locale", field("locale"), isTopicLocale);
  const blogTopic = choice(issues, "blogTopic", field("blogTopic"), isBlogTopic);
  const priority = priorityOf(issues, field("priority"));
  if (!issues.empty || !present(intent) || !present(locale)) {
    return err(issues.all);
  }
  return present(blogTopic) && present(priority)
    ? ok({ titleIdea, intent, targetKeyword, locale, blogTopic, priority })
    : err(issues.all);
}

/** حالة الموضوع بعد فشل دورة: يبقى في الانتظار حتى الفشل الثاني. */
export function topicAfterFailure(attempts: number): {
  readonly attempts: number;
  readonly status: TopicStatus;
} {
  const next = attempts + 1;
  return { attempts: next, status: next >= MAX_TOPIC_ATTEMPTS ? "failed" : "queued" };
}

/** أسباب توقف الدورة: تُحفظ في `failure_reason` وتُترجم في اللوحة. بلا نصوص ولا بيانات. */
export const GENERATION_FAILURES = [
  "budget_exhausted",
  "insufficient_sources",
  "safety_failed",
  "duplicate_topic",
  "gate_failed",
  "invalid_output",
  "model_refused",
  "model_error",
  "citations_changed",
  "personal_data",
  "stale",
] as const;
export type GenerationFailure = (typeof GENERATION_FAILURES)[number];

export function isGenerationFailure(value: unknown): value is GenerationFailure {
  return isOneOf(GENERATION_FAILURES, value);
}

const DAYS_IN_WEEK = 7;
const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;

function dayNumber(instant: Date, timeZone: string): number {
  const day = formatZonedDateTime(instant, timeZone).slice(0, DATE_LENGTH);
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY);
}

export interface CadenceRun {
  readonly startedAt: Date;
  readonly status: string;
}

/**
 * هل حان موعد مسودة؟ (الوتيرة N أسبوعيًا، بأيام النادي.) شرطان: أقل من N مسودة ناجحة في الأيام السبعة
 * الأخيرة (اليوم منها)، ومضى على آخر محاولة (أيًّا كانت نتيجتها) ⌊7/N⌋ يومًا على الأقل، فلا يعيد المؤقت
 * اليومي محاولة فاشلة كل يوم. الوتيرة 3: أيام 0 و2 و4 ثم 7…
 */
export function generationDue(input: {
  readonly cadence: number;
  readonly now: Date;
  readonly timeZone: string;
  readonly runs: readonly CadenceRun[];
}): boolean {
  const today = dayNumber(input.now, input.timeZone);
  const days = input.runs.map((run) => ({
    day: dayNumber(run.startedAt, input.timeZone),
    status: run.status,
  }));
  const recentDrafts = days.filter(
    (run) => run.status === "succeeded" && today - run.day < DAYS_IN_WEEK,
  ).length;
  const lastAttempt = Math.max(-Infinity, ...days.map((run) => run.day));
  const gap = Math.floor(DAYS_IN_WEEK / input.cadence);
  return recentDrafts < input.cadence && today - lastAttempt >= gap;
}
