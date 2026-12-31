import type { CategoryId } from '../types';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  /** Tailwind renk sınıfları (metin + arka plan). */
  tone: string;
  bar: string;
}

export const CATEGORIES: readonly CategoryMeta[] = [
  { id: 'daily', label: 'Günlük harcamalar', tone: 'text-sky-300 bg-sky-400/10', bar: 'bg-sky-400' },
  { id: 'groceries', label: 'Yemek & market', tone: 'text-lime-300 bg-lime-400/10', bar: 'bg-lime-400' },
  { id: 'restaurants', label: 'Restoran & kahve', tone: 'text-orange-300 bg-orange-400/10', bar: 'bg-orange-400' },
  { id: 'transport', label: 'Ulaşım', tone: 'text-cyan-300 bg-cyan-400/10', bar: 'bg-cyan-400' },
  { id: 'social', label: 'Sosyal hayat', tone: 'text-pink-300 bg-pink-400/10', bar: 'bg-pink-400' },
  { id: 'shopping', label: 'Alışveriş', tone: 'text-violet-300 bg-violet-400/10', bar: 'bg-violet-400' },
  { id: 'tech', label: 'Teknoloji & hobi', tone: 'text-indigo-300 bg-indigo-400/10', bar: 'bg-indigo-400' },
  { id: 'travel', label: 'Seyahat & tatil', tone: 'text-teal-300 bg-teal-400/10', bar: 'bg-teal-400' },
  { id: 'other', label: 'Diğer', tone: 'text-zinc-300 bg-zinc-400/10', bar: 'bg-zinc-400' },
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id: CategoryId): CategoryMeta {
  return BY_ID.get(id) ?? (BY_ID.get('other') as CategoryMeta);
}

export function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && BY_ID.has(value as CategoryId);
}
