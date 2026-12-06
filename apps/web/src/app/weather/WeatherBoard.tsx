import { useMemo, useState } from 'react';
import { ArrowUpRight, Search, Star } from 'lucide-react';
import { WEATHER_PERIOD_MS } from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import {
  beijingWeatherTime,
  clockText,
  filterWeatherZones,
  weatherCountdown,
  weatherPeriods,
  type WeatherCatalog,
} from './weather';
import { useEorzeaClock, useWeatherCatalog, useWeatherPreferences } from './weather-state';
import { WeatherClock } from './WeatherClock';
import { WeatherIcon } from './WeatherIcon';

function MapWeather({
  catalog,
  now,
  initialZoneId,
}: Readonly<{ catalog: WeatherCatalog; now: number; initialZoneId?: number }>) {
  const [preferences, save] = useWeatherPreferences();
  const [selectedId, setSelectedId] = useState(initialZoneId ?? preferences.selected);
  const [search, setSearch] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [notice, setNotice] = useState('');

  const zone = catalog.zones.find((item) => item.id === selectedId) ?? catalog.zones[0]!;
  const filtered = useMemo(
    () => filterWeatherZones(catalog.zones, search, preferences.favorites, onlyFavorites),
    [catalog.zones, search, preferences.favorites, onlyFavorites],
  );
  const selectedVisible = filtered.some((item) => item.id === zone.id);
  const period = Math.floor(now / WEATHER_PERIOD_MS);
  const forecast = useMemo(
    () => weatherPeriods(zone, period * WEATHER_PERIOD_MS),
    [zone, period],
  );
  const current = forecast[0]!;
  const next = forecast[1]!;
  const favorite = preferences.favorites.includes(zone.id);

  const choose = (id: number) => {
    setSelectedId(id);
    setNotice(
      save({ ...preferences, selected: id })
        ? ''
        : '当前浏览器无法保存偏好，本次选择仍可使用。',
    );
  };

  const toggleFavorite = () => {
    if (!favorite && preferences.favorites.length >= 6) {
      setNotice('最多关注 6 张地图，请先取消一项。');
      return;
    }
    const favorites = favorite
      ? preferences.favorites.filter((id) => id !== zone.id)
      : [...preferences.favorites, zone.id];
    setNotice(
      save({ ...preferences, selected: zone.id, favorites })
        ? ''
        : '当前浏览器无法保存偏好，关注仅在本次打开有效。',
    );
  };

  return (
    <section className="space-y-4" aria-label="地图天气查询">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <span className="visually-hidden">搜索地图</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={80}
            placeholder="搜索地图或地区，如：中拉诺西亚"
            className="pl-9"
          />
        </label>
        <Button
          type="button"
          variant={onlyFavorites ? 'secondary' : 'outline'}
          size="sm"
          aria-pressed={onlyFavorites}
          onClick={() => setOnlyFavorites((value) => !value)}
        >
          <Star className={cn('size-3.5', onlyFavorites && 'fill-current')} aria-hidden="true" />
          <span>仅关注</span>
        </Button>
      </div>

      <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>选择地图</span>
        <NativeSelect
          size="sm"
          value={selectedVisible ? zone.id : ''}
          onChange={(event) => choose(Number(event.target.value))}
        >
          {!selectedVisible ? (
            <option value="" disabled>
              {filtered.length ? '请选择搜索结果中的地图' : '没有匹配地图'}
            </option>
          ) : null}
          {filtered.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.region}
            </option>
          ))}
        </NativeSelect>
        <span className="tabular-nums">
          {filtered.length} 张地图{onlyFavorites ? ' · 仅显示关注' : ''}
        </span>
      </label>

      {!filtered.length ? (
        <output className="block rounded-lg border border-dashed border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
          没有找到匹配地图。{' '}
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setOnlyFavorites(false);
            }}
            className="font-semibold text-primary underline"
          >
            查看全部地图
          </button>
        </output>
      ) : null}

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <span className="text-xs text-muted-foreground">
            {zone.expansion} · {zone.region}
          </span>
          <h3 className="text-lg font-bold text-foreground">{zone.name}</h3>
        </div>
        <Button
          type="button"
          variant={favorite ? 'secondary' : 'outline'}
          size="sm"
          aria-pressed={favorite}
          onClick={toggleFavorite}
          aria-label={(favorite ? '取消关注' : '关注') + zone.name}
        >
          <Star className={cn('size-3.5', favorite && 'fill-current')} aria-hidden="true" />
          <span>{favorite ? '已关注' : '关注地图'}</span>
        </Button>
      </header>

      {notice ? (
        <output className="block rounded-lg bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]">
          {notice}
        </output>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="gap-2 border-t-2 border-t-[var(--mod-weather-fg)] py-3.5">
          <CardContent className="flex items-center gap-3 px-4">
            <WeatherIcon weather={current.weather} className="size-7" />
            <div>
              <span className="block text-xs text-muted-foreground">当前天气</span>
              <strong className="text-lg font-bold text-foreground">{current.weather}</strong>
            </div>
          </CardContent>
        </Card>
        <Card className="gap-2 border-t-2 border-t-primary/45 py-3.5">
          <CardContent className="space-y-0.5 px-4">
            <span className="block text-xs text-muted-foreground">距下个时段</span>
            <strong className="block text-lg font-bold text-primary tabular-nums">
              {weatherCountdown(current.endsAt, now)}
            </strong>
            <small className="block text-[11px] text-muted-foreground">
              现实时间 · 下期{next.weather}
            </small>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-2.5" aria-label="当前及后续八个天气时段">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-foreground">天气时段</h4>
          <span className="text-xs text-muted-foreground tabular-nums">
            ET 00:00 / 08:00 / 16:00 切换
          </span>
        </header>
        <ol className="divide-y divide-border/80 rounded-2xl border border-border/85 bg-card">
          {forecast.map((entry, index) => (
            <li
              key={entry.startsAt}
              aria-current={index === 0 ? 'time' : undefined}
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs',
                index === 0 && 'bg-secondary/45 font-semibold',
              )}
            >
              <div className="flex items-center gap-2">
                <WeatherIcon weather={entry.weather} />
                <strong className="font-semibold text-foreground">{entry.weather}</strong>
                {index === 0 ? <Badge variant="secondary">当前</Badge> : null}
              </div>
              <span className="text-muted-foreground tabular-nums">
                ET {clockText(entry.startsAt)}–{clockText(entry.endsAt)}
              </span>
              <time
                dateTime={new Date(entry.startsAt).toISOString()}
                className="text-muted-foreground tabular-nums"
              >
                {beijingWeatherTime(entry.startsAt)}
              </time>
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-muted-foreground">
          现实时间均为北京时间。相邻时段可能出现相同天气；每个时段为 8 ET 小时，即现实 23 分 20 秒。
        </p>
      </section>

      <details className="rounded-xl border border-border bg-muted/35 p-3.5 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-semibold text-foreground select-none">
          覆盖范围与计算说明
        </summary>
        <div className="mt-2 space-y-1 leading-relaxed">
          <p>
            收录 {catalog.zones.length} 张国服常规地图，天气表版本 {catalog.version}。{catalog.scope}
          </p>
          <p>
            昼夜按 ET 06:00–18:00 划分，地图实际亮度及天气可能被剧情覆盖。预测依赖设备时钟，时间不准时请先校准系统时间。
          </p>
          {catalog.excluded.length ? (
            <p>
              暂未收录：{catalog.excluded.map((item) => item.name + '（' + item.reason + '）').join('、')}。
            </p>
          ) : null}
          <a
            href="https://xivapi-v2.xivcdn.com/api/sheet/TerritoryType"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <span>地图天气数据来源</span>
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </a>
        </div>
      </details>
    </section>
  );
}

export function WeatherBoard({ initialZoneId }: Readonly<{ initialZoneId?: number }>) {
  const now = useEorzeaClock();
  const { data, error, retry } = useWeatherCatalog();

  let content = (
    <section>
      <output className="block text-sm text-muted-foreground">正在读取地图天气表…</output>
    </section>
  );
  if (error) {
    content = (
      <section>
        <p
          className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
          role="alert"
        >
          {error}{' '}
          <button type="button" onClick={retry} className="font-semibold underline">
            重试
          </button>
        </p>
      </section>
    );
  }
  if (data) {
    content = (
      <MapWeather catalog={data} now={now} {...(initialZoneId ? { initialZoneId } : {})} />
    );
  }

  return (
    <div className="space-y-5">
      <header className="space-y-0.5">
        <h3 className="font-serif text-xl font-bold text-foreground">艾欧泽亚时间与天气</h3>
        <p className="text-xs text-muted-foreground">找地图、看天气，把握下一个时段。</p>
      </header>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
        <aside className="space-y-2">
          <WeatherClock now={now} />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            艾欧泽亚一天 = 现实 70 分钟
            <br />
            昼夜时段：ET 06:00 / 18:00
          </p>
        </aside>
        {content}
      </div>
    </div>
  );
}
