import { ArrowUpRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { weatherCountdown, weatherPeriods } from './weather';
import { useEorzeaClock, useWeatherCatalog, useWeatherPreferences } from './weather-state';
import { WeatherClock } from './WeatherClock';
import { WeatherIcon } from './WeatherIcon';

export function WeatherHome({
  onOpenDetail,
}: Readonly<{ onOpenDetail: (zoneId?: number) => void }>) {
  const now = useEorzeaClock();
  const { data, error, retry } = useWeatherCatalog();
  const [preferences] = useWeatherPreferences();
  const zones = data?.zones.filter((zone) => preferences.favorites.includes(zone.id)) ?? [];

  return (
    <Card
      role="region"
      className="weather-home gap-3 border-border bg-card py-4 shadow-xs"
      aria-label="艾欧泽亚时间与天气"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <h2 className="font-serif text-[22px] leading-tight font-bold text-foreground">
          时间与天气
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => onOpenDetail()}
          className="text-primary"
        >
          <span>查看天气</span>
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Button>
      </CardHeader>

      <CardContent className="grid grid-cols-1 gap-3 px-5 group-data-[wide=true]/slot:grid-cols-[minmax(240px,0.7fr)_minmax(0,1fr)] group-data-[wide=true]/slot:gap-x-7">
        <div className="group-data-[wide=true]/slot:col-start-1 group-data-[wide=true]/slot:row-start-1">
          <WeatherClock now={now} />
        </div>

        <div className="space-y-2.5 group-data-[wide=true]/slot:col-start-2 group-data-[wide=true]/slot:row-span-2 group-data-[wide=true]/slot:row-start-1">
          {error ? (
            <p
              className="rounded-md bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
              role="alert"
            >
              {error}{' '}
              <button type="button" onClick={retry} className="font-semibold underline">
                重试
              </button>
            </p>
          ) : null}

          {!data && !error ? (
            <output className="block text-xs text-muted-foreground">正在读取地图天气…</output>
          ) : null}

          {data ? (
            <div className="divide-y divide-border/80">
              {zones.map((zone) => {
                const current = weatherPeriods(zone, now, 1)[0]!;
                return (
                  <button
                    type="button"
                    key={zone.id}
                    onClick={() => onOpenDetail(zone.id)}
                    aria-label={'查看' + zone.name + '天气'}
                    className="flex w-full items-center justify-between gap-3 py-2 text-left text-xs transition hover:bg-secondary/40"
                  >
                    <span className="font-medium text-foreground">{zone.name}</span>
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <WeatherIcon weather={current.weather} />
                      <span>{current.weather}</span>
                    </span>
                  </button>
                );
              })}
              {!zones.length ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenDetail()}
                  className="w-full justify-center border-dashed text-xs text-muted-foreground hover:text-primary"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>关注地图，在这里查看天气</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {zones[0] ? (
          <footer className="flex items-baseline gap-1.5 text-xs text-muted-foreground group-data-[wide=true]/slot:col-start-1 group-data-[wide=true]/slot:row-start-2">
            <span>距下个天气时段</span>
            <strong className="font-semibold text-primary tabular-nums">
              {weatherCountdown(weatherPeriods(zones[0], now, 1)[0]!.endsAt, now)}
            </strong>
            <span className="text-[11px]">现实时间</span>
          </footer>
        ) : null}
      </CardContent>
    </Card>
  );
}
