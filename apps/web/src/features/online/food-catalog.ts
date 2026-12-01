import { foodText as t } from "@/i18n/dictionaries/online-food-ar";

export interface FoodOption {
  readonly value: string;
  readonly label: string;
  readonly category: string;
  readonly searchText: string;
}

const groups = {
  protein: ["بيض", "دجاج", "لحم", "سمك", "سلمون", "تونة", "عدس", "حمص", "فول"],
  grains: ["شوفان", "أرز", "خبز", "خبز أسمر", "برغل", "كينوا", "بطاطس", "معكرونة"],
  vegetables: [
    "طماطم",
    "خيار",
    "جزر",
    "بروكلي",
    "سبانخ",
    "كوسا",
    "فلفل رومي",
    "خس",
    "بقدونس",
    "نعناع",
    "بصل",
    "كرفس",
  ],
  fruit: ["تمر", "فراولة", "تفاح", "موز", "رمان", "أفوكادو", "ليمون"],
  dairy: ["لبن", "حليب", "لبنة", "زبادي", "جبن قريش"],
  pantry: ["زيت زيتون", "زعتر", "لوز", "بذور الشيا", "طحينة", "عسل", "قرفة"],
} as const;

export function normalizeFoodSearch(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase("ar")
    .replace(/\u0640|[\u064B-\u065F]|\u0670/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/\s+/gu, " ")
    .trim();
}

export function foodIdentity(value: string): string {
  const bare = normalizeFoodSearch(value).replace(/^ال/u, "");
  return bare === "رز" ? "ارز" : bare;
}

const categories = new Map(
  Object.entries(groups).flatMap(([key, values]) =>
    values.map((value) => [foodIdentity(value), key as keyof typeof groups] as const),
  ),
);

function foodOption(value: string): FoodOption {
  const identity = foodIdentity(value);
  const category = categories.get(identity) ?? "other";
  const searchText =
    identity === "ارز" ? `${normalizeFoodSearch(value)} ارز رز` : normalizeFoodSearch(value);
  return { value, label: value, category: t.categories[category], searchText };
}

export const OTHER_FOOD_OPTION = foodOption(t.unknown);

export function buildFoodCatalog(
  meals: readonly { ingredients: readonly string[] }[],
  saved: readonly string[] = [],
): FoodOption[] {
  const catalog = new Map<string, FoodOption>();
  const unknown = foodIdentity(OTHER_FOOD_OPTION.value);
  for (const label of [...saved, ...meals.flatMap((meal) => meal.ingredients)]) {
    const identity = foodIdentity(label);
    if (identity && identity !== unknown && !catalog.has(identity)) {
      catalog.set(identity, foodOption(label));
    }
  }
  const order: readonly string[] = Object.values(t.categories);
  return [...catalog.values()].sort(
    (left, right) =>
      order.indexOf(left.category) - order.indexOf(right.category) ||
      left.label.localeCompare(right.label, "ar"),
  );
}
