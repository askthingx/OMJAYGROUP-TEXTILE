/** A design's category is stored as 1 to 4. The names are the `category1`…`category4` texts in i18n.ts. */
export const CATEGORIES = [1, 2, 3, 4] as const;
export type Category = (typeof CATEGORIES)[number];

export const categoryKey = (category: Category) => `category${category}` as const;
export const asCategory = (value: unknown): Category | null => CATEGORIES.find((c) => c === Number(value)) ?? null;
