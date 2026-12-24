/**
 * دوال تُنفَّذ داخل المتصفح (page.evaluate): كل دالة مكتفية بنفسها لأن Playwright يرسل نصها وحده.
 */
export interface RawRule {
  readonly chunk: string;
  readonly media: string;
  readonly selector: string;
  /** [خاصية مفصّلة، قيمة، important] */
  readonly declarations: readonly (readonly [string, string, boolean])[];
}

export function readRules(): RawRule[] {
  const expand = (text: string): [string, string, boolean][] =>
    text.split(/;(?![^(]*\))/).flatMap((chunk): [string, string, boolean][] => {
      const at = chunk.indexOf(":");
      if (at < 0) return [];
      const name = chunk.slice(0, at).trim();
      const raw = chunk.slice(at + 1).trim();
      const important = raw.endsWith("!important");
      const probe = document.createElement("i").style;
      probe.cssText = `${name}: ${raw}`;
      const longhands = name.startsWith("--") ? [] : [...probe];
      if (longhands.length === 0) return [[name, raw, important]];
      // المختصرة بمتغيرات لا قيمة لخاناتها المفصلة: يُؤخذ نصها
      return longhands.map((longhand): [string, string, boolean] => [
        longhand,
        probe.getPropertyValue(longhand) || `${name}:${raw}`,
        important,
      ]);
    });
  const out: RawRule[] = [];
  const walk = (list: CSSRuleList, chunk: string, media: string) => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) {
        const declarations = expand(rule.style.cssText);
        out.push({ chunk, media, selector: rule.selectorText, declarations });
      } else if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
        const kind = rule instanceof CSSMediaRule ? "media" : "supports";
        const condition = `@${kind} ${rule.conditionText}`;
        walk(rule.cssRules, chunk, media === "" ? condition : `${media} && ${condition}`);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    walk(sheet.cssRules, sheet.href?.split("/").pop() ?? "inline", "");
  }
  return out;
}

export interface Matches {
  readonly rtl: boolean;
  /** لكل محدِّد أرقام العناصر التي يطابقها. */
  readonly elements: readonly (readonly number[])[];
}

export function matchSelectors(
  selectors: readonly { readonly query: string; readonly states: readonly string[] }[],
): Matches {
  const all = [...document.querySelectorAll("body, body *, html")];
  const index = new Map(all.map((element, position) => [element, position]));
  const focusable = "a[href],button,input,select,textarea,summary,[tabindex]";
  const elements = selectors.map(({ query, states }) => {
    let matched: Element[];
    try {
      matched = [...document.querySelectorAll(query)];
    } catch {
      return [];
    }
    if (states.some((state) => state.startsWith("focus") && state !== "focus-within")) {
      matched = matched.filter((element) => element.matches(focusable));
    }
    if (states.includes("hover")) matched = matched.filter((element) => element.tagName !== "HTML");
    return matched.flatMap((element) => index.get(element) ?? []);
  });
  return { rtl: document.documentElement.dir === "rtl", elements };
}

/** أي شروط `@media`/`@supports` تسري في المقاس الحالي. */
export function activeConditions(chains: readonly string[]): boolean[] {
  return chains.map((chain) =>
    chain === ""
      ? true
      : chain.split(" && ").every((condition) => {
          const [kind, ...rest] = condition.split(" ");
          const text = rest.join(" ");
          return kind === "@media" ? window.matchMedia(text).matches : CSS.supports(text);
        }),
  );
}
