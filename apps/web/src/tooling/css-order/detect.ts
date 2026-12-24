import { compareSpecificity, type Specificity } from "./selector";

/**
 * كاشف خطر انقلاب الترتيب: إعلانان على العنصر والخاصية نفسيهما، بالأولوية والخصوصية نفسيهما، بقيمتين
 * مختلفتين، من ملفي CSS مختلفين. الفائز بينهما يقرره ترتيب تحميل الملفين، وتغيّره أي دفعة أنماط.
 */
export interface Declaration {
  readonly chunk: string;
  readonly selector: string;
  readonly specificity: Specificity;
  readonly states: readonly string[];
  /** سلسلة شروط `@media`/`@supports`؛ فارغة بلا شرط. */
  readonly media: string;
  readonly value: string;
  readonly important: boolean;
}

export interface Hit {
  readonly page: string;
  readonly property: string;
  /** أرقام الإعلانات التي تصيب هذا العنصر لهذه الخاصية. */
  readonly declarations: readonly number[];
}

export interface Risk {
  readonly property: string;
  readonly first: Declaration;
  readonly second: Declaration;
  readonly pages: readonly string[];
}

/** هل يسري الشرطان معًا في مقاس من مقاسات العينة؟ */
export type MediaOverlap = (conditions: readonly string[]) => boolean;

function precedence(a: Declaration, b: Declaration): number {
  return (
    Number(a.important) - Number(b.important) || compareSpecificity(a.specificity, b.specificity)
  );
}

function conflicts(a: Declaration, b: Declaration, overlap: MediaOverlap): boolean {
  return (
    a.chunk !== b.chunk &&
    a.value !== b.value &&
    precedence(a, b) === 0 &&
    overlap([a.media, b.media])
  );
}

/**
 * إعلان أعلى يحسم الزوج على هذا العنصر: يسري في كل حال يجتمعان فيها (حالاته من حالاتهما، وشرطه
 * شرطُ أحدهما أو بلا شرط)، فلا يبقى لترتيبهما أثر.
 */
function masked(a: Declaration, b: Declaration, others: readonly Declaration[]): boolean {
  const states = new Set([...a.states, ...b.states]);
  return others.some(
    (other) =>
      precedence(other, a) > 0 &&
      other.states.every((state) => states.has(state)) &&
      (other.media === "" || other.media === a.media || other.media === b.media),
  );
}

function ruleKey(declaration: Declaration): string {
  return `${declaration.media}~${declaration.selector}~${declaration.value}`;
}

export function findFlipRisks(
  declarations: readonly Declaration[],
  hits: readonly Hit[],
  overlap: MediaOverlap,
): Risk[] {
  const found = new Map<string, Risk & { readonly pages: string[] }>();
  for (const hit of hits) {
    const list = hit.declarations.flatMap((id) => declarations[id] ?? []);
    for (const [index, first] of list.entries()) {
      for (const second of list.slice(index + 1)) {
        if (!conflicts(first, second, overlap) || masked(first, second, list)) continue;
        const key = [hit.property, ...[ruleKey(first), ruleKey(second)].sort()].join("|");
        const risk = found.get(key) ?? { property: hit.property, first, second, pages: [] };
        if (!risk.pages.includes(hit.page)) risk.pages.push(hit.page);
        found.set(key, risk);
      }
    }
  }
  return [...found.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, risk]) => risk);
}

const SHOWN_PAGES = 3;

export function formatRisk(risk: Risk): string {
  const side = (declaration: Declaration) =>
    `  ${declaration.selector}${declaration.media === "" ? "" : ` [${declaration.media}]`} => ${declaration.value}  (${declaration.chunk})`;
  return [
    `${risk.property} (${risk.first.specificity.join(",")})`,
    side(risk.first),
    side(risk.second),
    `  pages: ${String(risk.pages.length)}, e.g. ${risk.pages.slice(0, SHOWN_PAGES).join(", ")}`,
  ].join("\n");
}
