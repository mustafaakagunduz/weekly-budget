import {
  Car,
  Coffee,
  Laptop,
  MoreHorizontal,
  Plane,
  ShoppingBag,
  ShoppingBasket,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CategoryId } from '../types';
import { getCategory } from '../lib/categories';
import { cx } from './ui';

const ICONS: Record<CategoryId, LucideIcon> = {
  daily: Wallet,
  groceries: ShoppingBasket,
  restaurants: Coffee,
  transport: Car,
  social: Users,
  shopping: ShoppingBag,
  tech: Laptop,
  travel: Plane,
  other: MoreHorizontal,
};

export function CategoryIcon({ category, size = 'md' }: { category: CategoryId; size?: 'sm' | 'md' }) {
  const Icon = ICONS[category];
  const meta = getCategory(category);
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-xl', meta.tone, size === 'sm' ? 'h-8 w-8' : 'h-10 w-10')}>
      <Icon size={size === 'sm' ? 15 : 18} strokeWidth={1.8} />
    </span>
  );
}
