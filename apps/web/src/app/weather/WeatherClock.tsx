import { cn } from '@/lib/utils';
import { clockText, eorzeaDaylight, weatherCountdown } from './weather';
import { WeatherIcon } from './WeatherIcon';

export function WeatherClock({ now }: Readonly<{ now: number }>) {
  const daylight = eorzeaDaylight(now);
  const percent = ((daylight.hour + daylight.minute / 60) / 24) * 100;

  return (
    <div
      className={cn(
        'space-y-2.5 rounded-2xl border p-4 shadow-2xs',
        daylight.daytime
          ? 'border-amber-200/80 bg-gradient-to-br from-amber-50/80 via-card to-sky-50/45 text-foreground'
          : 'border-indigo-200/80 bg-gradient-to-br from-indigo-50/75 via-card to-slate-100/50 text-foreground',
      )}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          艾欧泽亚时间 <abbr title="Eorzea Time">ET</abbr>
        </span>
        <span className="inline-flex items-center gap-1 font-medium text-foreground">
          <WeatherIcon night={!daylight.daytime} className="size-3.5" />
          {daylight.daytime ? '昼间' : '夜间'}
        </span>
      </div>

      <div
        className="font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums"
        aria-label={'艾欧泽亚时间 ' + clockText(now)}
      >
        {clockText(now)}
      </div>

      <div className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
        <span>{daylight.daytime ? '距夜间' : '距昼间'}</span>
        <strong className="font-semibold text-primary tabular-nums">
          {weatherCountdown(daylight.boundary, now)}
        </strong>
        <span className="text-[11px]">现实时间</span>
      </div>

      <div className="space-y-1">
        <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/85" aria-hidden="true">
          <div className="absolute inset-y-0 left-1/4 right-1/4 bg-amber-200/75" />
          <i
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary shadow-[0_0_8px_rgba(31,99,90,0.45)]"
            style={{ left: `${percent}%` }}
          />
        </div>
        <div
          className="flex justify-between text-[10px] text-muted-foreground tabular-nums"
          aria-hidden="true"
        >
          <span>00</span>
          <span>06</span>
          <span>12</span>
          <span>18</span>
          <span>24</span>
        </div>
      </div>
    </div>
  );
}
