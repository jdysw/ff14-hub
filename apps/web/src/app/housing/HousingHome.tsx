import { ArrowUpRight, Home } from 'lucide-react';
import { HOUSING_SOURCE, housingSizes, housingUses } from '@ff14-hub/shared/housing';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { chinaDateTime } from '../events/public-calendar-utils';
import {
  housingFilters,
  participation,
  phase,
  plotLocation,
  states,
  useHousing,
} from './housing-state';

export function HousingHome({ onOpen }: Readonly<{ onOpen: () => void }>) {
  const { worldName, selection, hasPreferences, result, plots, now, reload } = useHousing();
  const labels = housingFilters.flatMap(([key, , options]) => {
    const choice = selection[key];
    return choice ? [options[Number(choice)]] : [];
  });

  return (
    <Card
      role="region"
      className="gap-3 py-4"
      aria-label="房屋抽取"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-housing-bg)] text-[var(--mod-housing-fg)]"
            aria-hidden="true"
          >
            <Home className="size-4" />
          </span>
          <h2 className="font-serif text-[21px] leading-tight font-bold text-foreground">房屋抽取</h2>
        </div>
        <Button type="button" variant="ghost" size="xs" onClick={onOpen} className="text-primary">
          <span>{hasPreferences ? '筛选与详情' : '查询房源'}</span>
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Button>
      </CardHeader>

      <CardContent className="space-y-2.5 px-5">
        {!hasPreferences && (
          <p className="text-xs text-muted-foreground">
            选择服务器和筛选条件后，首页会显示匹配的房源。
          </p>
        )}

        {hasPreferences && (
          <>
            <p className="text-xs font-medium text-primary">
              {[worldName, ...labels].join(' · ')}
            </p>
            {!result && <output className="block text-xs text-muted-foreground">正在查询房源…</output>}
            {result && 'error' in result && (
              <p
                role="alert"
                className="rounded-md bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
              >
                暂时无法查询房源。{' '}
                <button type="button" onClick={reload} className="font-semibold underline">
                  重试
                </button>
              </p>
            )}
            {result && 'plots' in result && (
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <output className="font-semibold text-foreground tabular-nums">
                  {plots.length ? `匹配 ${plots.length} 条房源` : '没有符合当前筛选的房源。'}
                </output>
                <small className="text-[11px] text-muted-foreground tabular-nums">
                  获取于 {chinaDateTime(result.fetchedAt)}
                </small>
              </div>
            )}
            {plots.length > 0 && (
              <ul
                className="divide-y divide-border/80 group-data-[wide=true]/slot:grid group-data-[wide=true]/slot:grid-cols-2 group-data-[wide=true]/slot:gap-x-6"
                aria-label="匹配房源预览"
              >
                {plots.slice(0, 4).map((plot) => (
                  <li
                    key={`${plot.Area}-${plot.Slot}-${plot.ID}`}
                    className="-mx-1.5 space-y-0.5 rounded-lg px-1.5 py-2 text-xs transition-colors hover:bg-muted/35"
                  >
                    <strong className="block font-semibold text-foreground">
                      {plotLocation(plot)}
                    </strong>
                    <span className="block text-muted-foreground">
                      {housingSizes[plot.Size] ?? '尺寸待确认'} · {housingUses[plot.RegionType]} ·{' '}
                      {states[phase(plot, now)]}
                    </span>
                    <span className="block text-muted-foreground tabular-nums">
                      {plot.Price > 0 ? `${plot.Price.toLocaleString('zh-CN')} 金币` : '价格待确认'}{' '}
                      · 报名 {participation(plot)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <a
          href={HOUSING_SOURCE}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          <span>艾欧泽亚售楼中心</span>
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </a>
      </CardContent>
    </Card>
  );
}
