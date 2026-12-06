import { Search, Settings, SlidersHorizontal, Star } from 'lucide-react';
import { cn } from '@/lib/utils';

type IconName = 'search' | 'gear' | 'star' | 'starFill' | 'sliders';

/** Statically bundled Lucide icons; no remote requests or CSS mask assets. */
export function UiIcon({
  name,
  className,
}: {
  readonly name: IconName;
  readonly className?: string;
}) {
  const cls = cn('size-[18px] shrink-0', className);
  if (name === 'search') return <Search className={cls} aria-hidden="true" />;
  if (name === 'gear') return <Settings className={cls} aria-hidden="true" />;
  if (name === 'star') return <Star className={cls} aria-hidden="true" />;
  if (name === 'starFill') {
    return <Star className={cn(cls, 'fill-current')} aria-hidden="true" />;
  }
  return <SlidersHorizontal className={cls} aria-hidden="true" />;
}
