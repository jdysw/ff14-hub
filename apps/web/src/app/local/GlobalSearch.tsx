import { useEffect, useMemo, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import type { EventCalendarItem, FishRegion } from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { loadFishingCatalog, type CatalogFish } from '../fish/catalog';
import type { BrowserLink } from './directory-links';
import { loadPublicCalendar } from './public-resources';
import { SiteIcon } from './SiteIcon';
import { searchSite, type FeatureTarget, type FishSearchTarget } from './site-search';

type Scope = 'all' | 'links' | 'fish' | 'events' | 'features';

const featureHint: Record<FeatureTarget, string> = {
  plan: '安排今天的待办、关注鱼窗与活动节点',
  events: '查看活动日程和开始、结束时间',
  pvp: '纷争前线与水晶冲突地图轮换',
  market: '物品搜索、跨服在售价格与近期成交',
  weather: '艾欧泽亚时钟、昼夜与地图天气预报',
  housing: '查询国服在售地块和抽签进度',
  notes: '记录自己的游戏备忘',
  sync: '连接鱼糕与跨设备同步',
  backup: '导出、恢复本机个人数据',
  notifications: '管理提醒方式与通知权限',
};

function handleSearchKeyboard(event: KeyboardEvent<HTMLElement>, onClose: () => void): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    onClose();
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) {
    return;
  }
  const root = event.currentTarget.closest('#global-search-results');
  if (!root) return;
  const items = [...root.querySelectorAll<HTMLElement>('[data-search-result]')];
  const active = document.activeElement;
  const index = active instanceof HTMLElement ? items.indexOf(active) : -1;
  if (index < 0) return;
  event.preventDefault();
  items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
}

function SearchDataNotice({
  searching,
  fishError,
  eventError,
  linksError,
  setFishError,
  setEventError,
  setLoading,
  setEventLoading,
  setRetry,
  onRetryLinks,
  onClose,
}: Readonly<{
  searching: boolean;
  fishError: string;
  eventError: string;
  linksError: boolean;
  setFishError: Dispatch<SetStateAction<string>>;
  setEventError: Dispatch<SetStateAction<string>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setEventLoading: Dispatch<SetStateAction<boolean>>;
  setRetry: Dispatch<SetStateAction<number>>;
  onRetryLinks: (() => void) | undefined;
  onClose: () => void;
}>) {
  if (searching && (fishError || eventError || linksError)) {
    return (
      <output className="block rounded-lg border border-border border-l-4 border-l-[var(--status-warn-fg)] bg-[var(--status-warn-bg)]/55 px-3.5 py-2 text-xs text-[var(--status-warn-fg)]">
        {[linksError ? '公共网站目录暂不可用' : '', fishError, eventError].filter(Boolean).join('；')}
        。已加载的结果仍可使用。
        <Button
          type="button"
          variant="link"
          size="xs"
          className="ml-1.5 h-auto px-1 py-0 text-primary"
          onClick={() => {
            setFishError('');
            setEventError('');
            setLoading(true);
            setEventLoading(true);
            setRetry((n) => n + 1);
            if (linksError) onRetryLinks?.();
          }}
          onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
        >
          重试数据加载
        </Button>
      </output>
    );
  }
  return null;
}

function SearchResultGroups({
  visible,
  results,
  limit,
  onFish,
  region,
  onEvent,
  onFeature,
  onClose,
}: Readonly<{
  visible: (type: Scope) => boolean;
  results: ReturnType<typeof searchSite>;
  limit: number;
  onFish: (target: FishSearchTarget) => void;
  region: FishRegion;
  onEvent: (id: string) => void;
  onFeature: (target: FeatureTarget) => void;
  onClose: () => void;
}>) {
  return (
    <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 md:gap-x-8">
      {visible('links') && results.links.length > 0 ? (
        <section aria-label="网站搜索结果" className="min-w-0 space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-bold tracking-wide text-primary">
            <span>网站</span>
            <Badge variant="secondary" className="tabular-nums">
              {results.links.length}
            </Badge>
          </h3>
          <ul className="space-y-1.5">
            {results.links.slice(0, limit).map((l) => (
              <li key={l.id} className="min-w-0">
                <a
                  data-search-result
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
                  className="group flex min-h-14 items-center gap-3 rounded-xl border border-border/75 bg-background/55 px-3 py-2.5 text-left text-foreground no-underline transition hover:border-primary/35 hover:bg-secondary/60 hover:text-primary"
                >
                  <SiteIcon url={l.url} title={l.title} faviconUrl={l.faviconUrl} size="sm" />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm font-semibold">{l.title}</strong>
                    <small className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {l.category} · {l.description || new URL(l.url).hostname}
                    </small>
                  </span>
                  <ArrowUpRight
                    className="size-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {visible('fish') && results.fish.length > 0 ? (
        <section aria-label="鱼类搜索结果" className="min-w-0 space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-bold tracking-wide text-primary">
            <span>鱼类</span>
            <Badge variant="secondary" className="tabular-nums">
              {results.fish.length}
            </Badge>
          </h3>
          <ul className="space-y-1.5">
            {results.fish.slice(0, limit).map((f) => (
              <li key={f.id} className="min-w-0">
                <button
                  type="button"
                  data-search-result
                  onClick={() => onFish({ fishId: f.id, region })}
                  onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
                  className="flex min-h-14 w-full flex-col justify-center rounded-xl border border-border/75 bg-background/55 px-3.5 py-2.5 text-left text-foreground transition hover:border-primary/35 hover:bg-secondary/60 hover:text-primary"
                >
                  <strong className="block text-sm font-semibold">{f.name}</strong>
                  <small className="mt-0.5 block text-xs text-muted-foreground">
                    {f.location || f.zone} · {f.bait.join(' → ') || '鱼饵资料待补'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {visible('events') && results.events.length > 0 ? (
        <section aria-label="活动搜索结果" className="min-w-0 space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-bold tracking-wide text-primary">
            <span>活动</span>
            <Badge variant="secondary" className="tabular-nums">
              {results.events.length}
            </Badge>
          </h3>
          <ul className="space-y-1.5">
            {results.events.slice(0, limit).map((e) => (
              <li key={e.id} className="min-w-0">
                <button
                  type="button"
                  data-search-result
                  onClick={() => onEvent(e.id)}
                  onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
                  className="flex min-h-14 w-full flex-col justify-center rounded-xl border border-border/75 bg-background/55 px-3.5 py-2.5 text-left text-foreground transition hover:border-primary/35 hover:bg-secondary/60 hover:text-primary"
                >
                  <strong className="block text-sm font-semibold">{e.title}</strong>
                  <small className="mt-0.5 block text-xs text-muted-foreground">
                    {e.category || '官方活动'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {visible('features') && results.features.length > 0 ? (
        <section aria-label="功能搜索结果" className="min-w-0 space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-bold tracking-wide text-primary">
            <span>功能</span>
            <Badge variant="secondary" className="tabular-nums">
              {results.features.length}
            </Badge>
          </h3>
          <ul className="space-y-1.5">
            {results.features.map((f) => (
              <li key={f.id} className="min-w-0">
                <button
                  type="button"
                  data-search-result
                  onClick={() => onFeature(f.id)}
                  onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
                  className="flex min-h-14 w-full flex-col justify-center rounded-xl border border-border/75 bg-background/55 px-3.5 py-2.5 text-left text-foreground transition hover:border-primary/35 hover:bg-secondary/60 hover:text-primary"
                >
                  <strong className="block text-sm font-semibold">{f.title}</strong>
                  <small className="mt-0.5 block text-xs text-muted-foreground">
                    {featureHint[f.id]}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function GlobalSearch({
  query,
  links,
  linksLoading = false,
  linksError = false,
  onRetryLinks,
  initialRegion,
  onFish,
  onEvent,
  onFeature,
  onClose,
}: Readonly<{
  query: string;
  links: readonly BrowserLink[];
  linksLoading?: boolean;
  linksError?: boolean;
  onRetryLinks?: () => void;
  initialRegion: FishRegion;
  onFish: (target: FishSearchTarget) => void;
  onEvent: (id: string) => void;
  onFeature: (target: FeatureTarget) => void;
  onClose: () => void;
}>) {
  const [region, setRegion] = useState(initialRegion);
  const [fish, setFish] = useState<CatalogFish[]>([]);
  const [events, setEvents] = useState<EventCalendarItem[]>([]);
  const [fishError, setFishError] = useState('');
  const [eventError, setEventError] = useState('');
  const [loading, setLoading] = useState(true);
  const [eventLoading, setEventLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(6);
  const [scope, setScope] = useState<Scope>('all');
  const searching = Boolean(query.trim());

  useEffect(() => {
    if (!searching) return;
    let alive = true;
    void loadFishingCatalog(region)
      .then((value) => {
        if (alive) setFish(value.fish);
      })
      .catch(() => {
        if (alive) setFishError('鱼类目录暂不可用');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [region, retry, searching]);

  useEffect(() => {
    if (!searching) return;
    let alive = true;
    void loadPublicCalendar()
      .then((value) => {
        if (alive) setEvents(value.events);
      })
      .catch(() => {
        if (alive) setEventError('活动数据暂不可用');
      })
      .finally(() => {
        if (alive) setEventLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [retry, searching]);

  const results = useMemo(() => searchSite(query, links, fish, events), [query, links, fish, events]);
  const total =
    results.links.length + results.fish.length + results.events.length + results.features.length;
  const selected = scope === 'all' || results[scope].length ? scope : 'all';
  const scopes: readonly [Scope, string, number][] = [
    ['all', '全部', total],
    ['links', '网站', results.links.length],
    ['fish', '鱼类', results.fish.length],
    ['events', '活动', results.events.length],
    ['features', '功能', results.features.length],
  ];
  const visible = (type: Scope) => selected === 'all' || selected === type;

  return (
    <Card
      id="global-search-results"
      role="region"
      aria-label="全站搜索结果"
      className="gap-4 border-primary/25 border-t-2 border-t-primary bg-card py-5 shadow-md"
    >
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-0">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary sm:inline-flex">
            <Search className="size-4" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-foreground">
              {searching ? '搜索结果' : '想找些什么？'}
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              {searching
                ? '网站、鱼类、活动与功能，一处查找。'
                : '输入名称、鱼饵、网站别名或用途，也可以从常用功能开始。'}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClose}
          onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
          className="shrink-0 rounded-full text-muted-foreground"
        >
          <X className="size-3.5" aria-hidden="true" />
          <span>收起</span>
          <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground sm:inline">
            Esc
          </kbd>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {searching ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <fieldset
              className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0"
              aria-label="搜索结果类型"
            >
              {scopes
                .filter(([value, , count]) => value === 'all' || count > 0)
                .map(([value, label, count]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={selected === value}
                    onClick={() => {
                      setScope(value);
                      setLimit(6);
                    }}
                    onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
                    className={cn(
                      'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition sm:text-sm',
                      selected === value
                        ? 'bg-primary font-semibold text-primary-foreground shadow-2xs'
                        : 'bg-muted/70 text-muted-foreground hover:bg-secondary hover:text-foreground',
                    )}
                  >
                    <span>{label}</span>
                    <span className="tabular-nums opacity-80">{count}</span>
                  </button>
                ))}
            </fieldset>

            <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              <span>鱼类区服</span>
              <NativeSelect
                size="sm"
                aria-label="全站搜索鱼类区服"
                value={region}
                onChange={(e) => {
                  setFish([]);
                  setFishError('');
                  setLoading(true);
                  setRegion(e.target.value as FishRegion);
                  setLimit(6);
                }}
                onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
              >
                <option value="cn">国服</option>
                <option value="global">国际服</option>
              </NativeSelect>
            </label>
          </div>
        ) : null}

        {searching ? (
          <output className="block text-xs text-muted-foreground tabular-nums">
            找到 {total} 项结果{loading || eventLoading || linksLoading ? ' · 其他资料加载中' : ''}
          </output>
        ) : null}

        <SearchDataNotice
          {...{
            searching,
            fishError,
            eventError,
            linksError,
            setFishError,
            setEventError,
            setLoading,
            setEventLoading,
            setRetry,
            onRetryLinks,
          }}
          onClose={onClose}
        />

        {!searching ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {results.features
              .filter((f) => ['notes', 'events', 'pvp', 'backup'].includes(f.id))
              .map((f) => (
                <button
                  type="button"
                  key={f.id}
                  data-search-result
                  onClick={() => onFeature(f.id)}
                  onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
                  className="flex flex-col gap-1 rounded-xl border border-border/80 bg-background/60 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:bg-secondary/60 hover:shadow-xs"
                >
                  <span className="text-sm font-semibold text-foreground">{f.title}</span>
                  <small className="text-xs leading-relaxed text-muted-foreground">
                    {featureHint[f.id]}
                  </small>
                </button>
              ))}
          </div>
        ) : (
          <SearchResultGroups
            {...{ visible, results, limit, onFish, region, onEvent, onFeature }}
            onClose={onClose}
          />
        )}

        {searching &&
        Math.max(
          ...(['links', 'fish', 'events'] as const)
            .filter((type) => visible(type))
            .map((type) => results[type].length),
          0,
        ) > limit ? (
          <div className="flex justify-center pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLimit((n) => n + 12)}
              onKeyDown={(event) => handleSearchKeyboard(event, onClose)}
            >
              显示更多结果
            </Button>
          </div>
        ) : null}

        {searching && !loading && !eventLoading && !linksLoading && !total ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/40 px-4 py-6 text-center">
            <h3 className="text-base font-semibold text-foreground">还没有找到匹配项</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              试试更短的名称、鱼饵、网站别名，或“备份”“PVP”等功能用途。
            </p>
          </div>
        ) : null}

        <div className="hidden items-center justify-end gap-3 border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground sm:flex">
          <span>↑↓ 选择条目</span>
          <span>Enter 打开</span>
          <span>Esc 收起</span>
        </div>
      </CardContent>
    </Card>
  );
}
