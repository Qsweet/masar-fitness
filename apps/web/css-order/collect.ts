import type { Page } from "@playwright/test";
import type { Declaration, Hit, MediaOverlap } from "../src/tooling/css-order/detect";
import {
  physicalProperty,
  prepareSelector,
  specificity,
  splitSelectorList,
  type PreparedSelector,
} from "../src/tooling/css-order/selector";
import { activeConditions, matchSelectors, readRules, type RawRule } from "./browser";

/** مقاسات تُقيَّم فيها شروط الوسائط: شرطان متعارضان فقط إن سريا معًا في أحدها. */
const WIDTHS = "360 600 768 900 1100 1440 1920".split(" ").map(Number);
const HEIGHT = 900;
const VIEWPORTS = WIDTHS.map((width) => ({ width, height: HEIGHT }));
const THEMES = ["dark", "light"] as const;

interface Entry {
  readonly prepared: PreparedSelector;
  readonly properties: readonly (readonly [string, number])[];
}

export interface Collection {
  readonly declarations: Declaration[];
  readonly hits: Hit[];
  readonly overlap: MediaOverlap;
  add: (page: Page, name: string) => Promise<void>;
}

function entriesOf(
  rules: readonly RawRule[],
  ids: Map<string, number>,
  declarations: Declaration[],
) {
  const entries: Entry[] = [];
  for (const rule of rules) {
    for (const selector of splitSelectorList(rule.selector)) {
      const prepared = prepareSelector(selector);
      const properties = rule.declarations.map(([property, value, important]) => {
        const key = [rule.chunk, rule.media, selector, property, value, important].join("\u0001");
        let id = ids.get(key);
        if (id === undefined) {
          const { chunk, media } = rule;
          const { states } = prepared;
          const weight = specificity(selector);
          id =
            declarations.push({
              chunk,
              media,
              selector,
              value,
              important,
              states,
              specificity: weight,
            }) - 1;
          ids.set(key, id);
        }
        return [property, id] as const;
      });
      entries.push({ prepared, properties });
    }
  }
  return entries;
}

async function hitsOf(page: Page, name: string, entries: readonly Entry[]): Promise<Hit[]> {
  const matches = await page.evaluate(
    matchSelectors,
    entries.map(({ prepared }) => ({ query: prepared.query, states: prepared.states })),
  );
  const byTarget = new Map<string, { property: string; ids: Set<number> }>();
  for (const [index, { prepared, properties }] of entries.entries()) {
    for (const element of matches.elements[index] ?? []) {
      for (const [property, id] of properties) {
        const physical = physicalProperty(property, matches.rtl);
        const key = `${String(element)}${prepared.pseudo}|${physical}`;
        const target = byTarget.get(key) ?? { property: physical, ids: new Set<number>() };
        byTarget.set(key, target);
        target.ids.add(id);
      }
    }
  }
  return [...byTarget.values()]
    .filter(({ ids }) => ids.size > 1)
    .map(({ property, ids }) => ({ page: name, property, declarations: [...ids] }));
}

export function createCollection(): Collection {
  const declarations: Declaration[] = [];
  const hits: Hit[] = [];
  const ids = new Map<string, number>();
  const seenHits = new Set<string>();
  const active = new Map<string, boolean[]>();
  const overlap: MediaOverlap = (chains) =>
    VIEWPORTS.some((_, index) => chains.every((chain) => active.get(chain)?.[index] === true));

  const measureConditions = async (page: Page, rules: readonly RawRule[]) => {
    const missing = [...new Set(rules.map((rule) => rule.media))].filter((m) => !active.has(m));
    if (missing.length === 0) return;
    const original = page.viewportSize();
    for (const chain of missing) active.set(chain, []);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      const results = await page.evaluate(activeConditions, missing);
      missing.forEach((chain, index) => active.get(chain)?.push(results[index] === true));
    }
    if (original) await page.setViewportSize(original);
  };

  const add = async (page: Page, name: string) => {
    const rules = await page.evaluate(readRules);
    await measureConditions(page, rules);
    const entries = entriesOf(rules, ids, declarations);
    for (const theme of THEMES) {
      await page.evaluate((value) => {
        document.documentElement.setAttribute("data-theme", value);
      }, theme);
      for (const hit of await hitsOf(page, name, entries)) {
        const key = `${name}|${hit.property}|${hit.declarations.join(",")}`;
        if (!seenHits.has(key)) hits.push(hit);
        seenHits.add(key);
      }
    }
  };
  return { declarations, hits, overlap, add };
}
