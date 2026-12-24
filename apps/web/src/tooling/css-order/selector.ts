/** تحليل المحدِّدات لحارس ترتيب CSS (docs/CSS_ORDER.md): الخصوصية، وما يُطابَق في DOM، والحالات. */
export type Specificity = readonly [number, number, number];

const PSEUDO_ELEMENT = /::?(before|after|placeholder|marker|backdrop|-webkit-[\w-]+|selection)\b/g;
const STATE =
  /:(hover|focus-visible|focus-within|focus|active|visited|checked|disabled|target|invalid|user-invalid|placeholder-shown|autofill)(?![\w-])/g;

/** يقسم قائمة المحدِّدات على الفواصل خارج الأقواس. */
export function splitSelectorList(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index += 1) {
    const char = list[index];
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(list.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((part) => part.trim());
}

/** موضع القوس المغلق للقوس المفتوح قبل `from`. */
function closing(text: string, from: number): number {
  let depth = 1;
  let index = from;
  for (; index < text.length && depth > 0; index += 1) {
    if (text[index] === "(") depth += 1;
    else if (text[index] === ")") depth -= 1;
  }
  return index;
}

export function compareSpecificity(a: Specificity, b: Specificity): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** خصوصية محدِّد واحد: `:where` صفر، و`:is/:not/:has` بأعلى وسيطاتها. */
export function specificity(selector: string): Specificity {
  const total: [number, number, number] = [0, 0, 0];
  const add = (value: Specificity) => {
    total[0] += value[0];
    total[1] += value[1];
    total[2] += value[2];
  };
  let rest = selector;
  const functional = /:(is|not|has|where)\(/;
  for (let match = functional.exec(rest); match; match = functional.exec(rest)) {
    const open = match.index + match[0].length;
    const end = closing(rest, open);
    if (match[1] !== "where") {
      const inner = splitSelectorList(rest.slice(open, end - 1)).map(specificity);
      add(inner.sort(compareSpecificity).at(-1) ?? [0, 0, 0]);
    }
    rest = `${rest.slice(0, match.index)} ${rest.slice(end)}`;
  }
  rest = rest.replace(/\[[^\]]*\]/g, () => ((total[1] += 1), " "));
  rest = rest.replace(/::[\w-]+(\([^)]*\))?/g, () => ((total[2] += 1), " "));
  total[0] += (rest.match(/#[\w-]+/g) ?? []).length;
  total[1] += (rest.match(/\.[\w-]+|:[\w-]+(\([^)]*\))?/g) ?? []).length;
  total[2] += (rest.replace(/[#.:][\w-]+(\([^)]*\))?/g, "").match(/[a-z][\w-]*/gi) ?? []).length;
  return total;
}

export interface PreparedSelector {
  /** ما يُمرَّر إلى querySelectorAll: بلا عناصر زائفة ولا حالات تفاعل. */
  readonly query: string;
  readonly pseudo: string;
  /** حالات يجب أن تقع كي تسري القاعدة (ما داخل `:not` ليس منها). */
  readonly states: readonly string[];
}

export function prepareSelector(selector: string): PreparedSelector {
  const pseudo = selector.match(PSEUDO_ELEMENT)?.[0] ?? "";
  const states = [...selector.replace(/:not\([^()]*\)/g, "").matchAll(STATE)].map(
    (match) => match[1] ?? "",
  );
  const marker = "\u0001";
  const query = selector
    .replace(PSEUDO_ELEMENT, marker)
    .replace(STATE, marker)
    .replaceAll(`:not(${marker})`, "")
    .replace(new RegExp(`(^|[\\s>+~(])${marker}+`, "g"), "$1*")
    .replaceAll(marker, "")
    .trim();
  return { query: query === "" ? "*" : query, pseudo, states };
}

/** الخاصية المنطقية باسمها الفيزيائي، فيتعارض `margin-block-start` مع `margin-top`. */
export function physicalProperty(property: string, rtl: boolean): string {
  if (property.startsWith("--")) return property;
  return property
    .replace(/inline-start/, rtl ? "right" : "left")
    .replace(/inline-end/, rtl ? "left" : "right")
    .replace(/block-start/, "top")
    .replace(/block-end/, "bottom")
    .replace(/^(min-|max-)?inline-size$/, "$1width")
    .replace(/^(min-|max-)?block-size$/, "$1height")
    .replace(/^inset-(top|left|right|bottom)$/, "$1");
}
