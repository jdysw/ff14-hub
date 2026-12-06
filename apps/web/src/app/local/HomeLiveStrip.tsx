import { useEffect, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  CloudSun,
  Fish,
  Home,
  MoonStar,
  Store,
  Sun,
  Swords,
} from 'lucide-react';
import type { HomeSection } from './store';
import { clockText, eorzeaDaylight, weatherCountdown } from '../weather/weather';
import { cn } from '@/lib/utils';

const QUICK_TOOLS: ReadonlyArray<{
  id: HomeSection;
  label: string;
  icon: typeof Calendar;
  tint: string;
}> = [
  { id: 'events', label: '活动日历', icon: Calendar, tint: 'text-[var(--mod-events-fg)]' },
  { id: 'fishing', label: '鱼窗时钟', icon: Fish, tint: 'text-[var(--mod-fish-fg)]' },
  { id: 'pvp', label: 'PVP 轮换', icon: Swords, tint: 'text-[var(--mod-pvp-fg)]' },
  { id: 'market', label: '市场查价', icon: Store, tint: 'text-[var(--mod-market-fg)]' },
  { id: 'weather', label: '天气预报', icon: CloudSun, tint: 'text-[var(--mod-weather-fg)]' },
  { id: 'housing', label: '房屋抽取', icon: Home, tint: 'text-[var(--mod-housing-fg)]' },
  { id: 'notes', label: '待办备忘', icon: CheckSquare, tint: 'text-[var(--mod-todo-fg)]' },
];

const cnDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
});

export function HomeLiveStrip({
  onOpenTool,
}: Readonly<{
  onOpenTool: (section: HomeSection) => void;
}>) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const update = () => setNow(Date.now());
    const id = window.setInterval(update, 1_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  const daylight = eorzeaDaylight(now);
  const etClock = clockText(now);
  const etCountdown = weatherCountdown(daylight.boundary, now);

  return (
    <section
      aria-label="实时状态与工具直达"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/85 bg-card/90 px-4 py-2.5 shadow-[0_1px_2px_rgba(25,43,48,0.03)] backdrop-blur-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenTool('weather')}
          title={`艾欧泽亚时间 ${etClock}（${daylight.daytime ? '昼间' : '夜间'}，${etCountdown} 后切换）`}
          className={cn(
            'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition hover:shadow-xs',
            daylight.daytime
              ? 'border-amber-200/90 bg-amber-50/80 text-amber-950'
              : 'border-indigo-200/90 bg-indigo-50/80 text-indigo-950',
          )}
        >
          {daylight.daytime ? (
            <Sun className="size-3.5 text-amber-600" aria-hidden="true" />
          ) : (
            <MoonStar className="size-3.5 text-indigo-600" aria-hidden="true" />
          )}
          <span className="font-mono font-bold tabular-nums">ET {etClock}</span>
          <span className="hidden opacity-75 tabular-nums sm:inline">
            {daylight.daytime ? '昼' : '夜'} · {etCountdown}
          </span>
        </button>

        <time
          dateTime={new Date(now).toISOString()}
          title="北京时间"
          className="hidden items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums md:inline-flex"
        >
          <i
            className="inline-block size-1.5 rounded-full bg-primary shadow-[0_0_0_3px_rgba(31,99,90,0.14)]"
            aria-hidden="true"
          />
          <span>{cnDateFormatter.format(now)}</span>
        </time>
      </div>

      <nav
        aria-label="工具直达"
        className="flex max-w-full items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {QUICK_TOOLS.map(({ id, label, icon: Icon, tint }) => (
          <button
            key={id}
            type="button"
            onClick={() => onOpenTool(id)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:border-border hover:bg-secondary/75 hover:text-foreground"
          >
            <Icon className={cn('size-3.5', tint)} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </section>
  );
}
