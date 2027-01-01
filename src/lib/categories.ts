import type { CategoryId } from '../types';

/** Kategori görünümü. Görünen ad çeviri dosyalarında: categories.<id> */
export interface CategoryMeta {
  id: CategoryId;
  /** İkon rengi (Tailwind metin sınıfı). */
  tone: string;
  bar: string;
}

export const CATEGORIES: readonly CategoryMeta[] = [
  { id: 'daily', tone: 'text-sky-300', bar: 'bg-sky-400' },
  { id: 'groceries', tone: 'text-lime-300', bar: 'bg-lime-400' },
  { id: 'restaurants', tone: 'text-orange-300', bar: 'bg-orange-400' },
  { id: 'transport', tone: 'text-cyan-300', bar: 'bg-cyan-400' },
  { id: 'social', tone: 'text-pink-300', bar: 'bg-pink-400' },
  { id: 'shopping', tone: 'text-violet-300', bar: 'bg-violet-400' },
  { id: 'tech', tone: 'text-indigo-300', bar: 'bg-indigo-400' },
  { id: 'travel', tone: 'text-teal-300', bar: 'bg-teal-400' },
  { id: 'other', tone: 'text-zinc-300', bar: 'bg-zinc-400' },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id: CategoryId): CategoryMeta {
  return BY_ID.get(id) ?? (BY_ID.get('other') as CategoryMeta);
}

export function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && BY_ID.has(value as CategoryId);
}
